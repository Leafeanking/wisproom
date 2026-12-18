import type { Connection, ConnectionContext, WSMessage } from "partyserver";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as Y from "yjs";
import { YServer } from "y-partyserver";
import {
  ALARM_RESCHEDULE_THROTTLE_MS,
  MAX_ROOM_CONNECTIONS,
  MAX_ROOM_LIFETIME_MS,
  MAX_WS_FRAME_BYTES,
  ROOM_TTL_MS,
} from "../shared/contracts";

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_QUERY_AWARENESS = 3;
const YPS_AWARENESS_IDS_KEY = "__ypsAwarenessIds";
const CC_AWARENESS_CLOCKS_KEY = "__ccAwarenessClocks";
const CC_AWARENESS_STATES_KEY = "__ccAwarenessStates";
const MAX_SNAPSHOT_FIELD_CHARS = 1200;
const MAX_SNAPSHOT_TOTAL_CHARS = 1400;
const ROOM_CREATED_AT_KEY = "__ccRoomCreatedAt";
const TEXT_ENCODER = new TextEncoder();

type AwarenessSnapshotEntry = {
  json: string;
  stripped: boolean;
};

type PersistedDocRow = {
  [key: string]: SqlStorageValue;
  state: ArrayBuffer;
};

export class InterviewRoom extends YServer<Env> {
  static options = {
    hibernate: true,
  };

  static callbackOptions = {
    debounceWait: 50,
    debounceMaxWait: 100,
  };

  private isWiping = false;
  private lastAlarmScheduledAt = 0;
  private readonly connAwarenessClocks = new Map<string, Map<number, number>>();
  private readonly connAwarenessSnapshots = new Map<
    string,
    Map<number, AwarenessSnapshotEntry>
  >();
  private readonly skipSaveOnCloseIds = new Set<string>();

  private getPersistedAwarenessClocks(connection: Connection): Map<number, number> {
    const map = new Map<number, number>(
      this.connAwarenessClocks.get(connection.id) ?? []
    );
    try {
      const state = connection.state as Record<string, unknown> | null;
      const saved = state?.[CC_AWARENESS_CLOCKS_KEY];
      if (Array.isArray(saved)) {
        for (const pair of saved) {
          if (
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === "number" &&
            typeof pair[1] === "number"
          ) {
            const prev = map.get(pair[0]) ?? -1;
            if (pair[1] > prev) {
              map.set(pair[0], pair[1]);
            }
          }
        }
      }
    } catch {
      // Ignore invalid attachment state
    }
    return map;
  }

  private getPersistedAwarenessSnapshots(
    connection: Connection
  ): Map<number, AwarenessSnapshotEntry> {
    const map = new Map<number, AwarenessSnapshotEntry>(
      this.connAwarenessSnapshots.get(connection.id) ?? []
    );
    try {
      const state = connection.state as Record<string, unknown> | null;
      const saved = state?.[CC_AWARENESS_STATES_KEY];
      if (Array.isArray(saved)) {
        for (const entry of saved) {
          if (
            Array.isArray(entry) &&
            entry.length === 2 &&
            typeof entry[0] === "number" &&
            typeof entry[1] === "object" &&
            entry[1] !== null &&
            typeof (entry[1] as AwarenessSnapshotEntry).json === "string"
          ) {
            if (!map.has(entry[0])) {
              map.set(entry[0], {
                json: (entry[1] as AwarenessSnapshotEntry).json,
                stripped: Boolean((entry[1] as AwarenessSnapshotEntry).stripped),
              });
            }
          }
        }
      }
    } catch {
      // Ignore invalid attachment state
    }
    return map;
  }

  private inspectBinaryMessageType(
    message: WSMessage
  ): { msgType: number; syncSubType: number | null } | null {
    if (typeof message === "string") return null;
    const bytes =
      message instanceof Uint8Array
        ? message
        : message instanceof ArrayBuffer
          ? new Uint8Array(message)
          : new Uint8Array(
              (message as ArrayBufferView).buffer,
              (message as ArrayBufferView).byteOffset,
              (message as ArrayBufferView).byteLength
            );
    if (bytes.byteLength === 0) return null;
    try {
      const dec = decoding.createDecoder(bytes);
      const msgType = decoding.readVarUint(dec);
      if (msgType === MESSAGE_SYNC && decoding.hasContent(dec)) {
        return { msgType, syncSubType: decoding.readVarUint(dec) };
      }
      return { msgType, syncSubType: null };
    } catch {
      return null;
    }
  }

  private rehydrateAwarenessFromConnections(): void {
    for (const conn of this.getConnections()) {
      const clocks = this.getPersistedAwarenessClocks(conn);
      const snapshots = this.getPersistedAwarenessSnapshots(conn);
      if (snapshots.size === 0) continue;

      const missing: Array<{
        clientId: number;
        clock: number;
        json: string;
      }> = [];
      for (const [clientId, snap] of snapshots.entries()) {
        if (this.document.awareness.states.has(clientId)) continue;
        const rawClock = clocks.get(clientId) ?? 1;
        const effectiveClock =
          snap.stripped && rawClock > 1
            ? Math.max(1, rawClock - 1)
            : Math.max(1, rawClock);
        missing.push({ clientId, clock: effectiveClock, json: snap.json });
      }
      if (missing.length === 0) continue;

      const innerEnc = encoding.createEncoder();
      encoding.writeVarUint(innerEnc, missing.length);
      for (const entry of missing) {
        encoding.writeVarUint(innerEnc, entry.clientId);
        encoding.writeVarUint(innerEnc, entry.clock);
        encoding.writeVarString(innerEnc, entry.json);
      }

      try {
        awarenessProtocol.applyAwarenessUpdate(
          this.document.awareness,
          encoding.toUint8Array(innerEnc),
          conn
        );
      } catch {
        // Ignore corrupt snapshot entry
      }
    }
  }

  private sendExistingAwarenessTo(connection: Connection): void {
    const awarenessStates = this.document.awareness.getStates();
    if (awarenessStates.size === 0) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(
        this.document.awareness,
        Array.from(awarenessStates.keys())
      )
    );
    const packet = encoding.toUint8Array(encoder);
    try {
      connection.send(packet);
    } catch {
      // Ignore closed socket
    }
  }

  private requestAwarenessFromPeers(excludeConnection?: Connection): void {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_QUERY_AWARENESS);
    const packet = encoding.toUint8Array(encoder);
    for (const conn of this.getConnections()) {
      if (excludeConnection && conn.id === excludeConnection.id) continue;
      try {
        conn.send(packet);
      } catch {
        // Ignore closed socket
      }
    }
  }

  private recordAwarenessFrame(
    connection: Connection,
    message: WSMessage
  ): Array<{ clientId: number; clock: number }> {
    if (typeof message === "string") return [];
    const bytes =
      message instanceof Uint8Array
        ? message
        : message instanceof ArrayBuffer
          ? new Uint8Array(message)
          : new Uint8Array(
              (message as ArrayBufferView).buffer,
              (message as ArrayBufferView).byteOffset,
              (message as ArrayBufferView).byteLength
            );

    const explicitlyRemoved: Array<{ clientId: number; clock: number }> = [];
    try {
      const outerDec = decoding.createDecoder(bytes);
      const msgType = decoding.readVarUint(outerDec);
      if (msgType !== MESSAGE_AWARENESS) return [];

      const awarenessBytes = decoding.readVarUint8Array(outerDec);
      const innerDec = decoding.createDecoder(awarenessBytes);
      const len = decoding.readVarUint(innerDec);
      const tracked = this.getPersistedAwarenessClocks(connection);
      const snapshots = this.getPersistedAwarenessSnapshots(connection);

      for (let i = 0; i < len; i += 1) {
        const clientId = decoding.readVarUint(innerDec);
        const clock = decoding.readVarUint(innerDec);
        const stateJson = decoding.readVarString(innerDec);
        const parsed = JSON.parse(stateJson) as unknown;
        if (parsed === null) {
          tracked.delete(clientId);
          snapshots.delete(clientId);
          explicitlyRemoved.push({ clientId, clock });
        } else {
          tracked.set(clientId, clock);
          if (stateJson.length <= MAX_SNAPSHOT_FIELD_CHARS) {
            snapshots.set(clientId, { json: stateJson, stripped: false });
          } else if (typeof parsed === "object") {
            const { aiStream: _omit, ...rest } = parsed as Record<string, unknown>;
            const compactJson = JSON.stringify(rest);
            if (compactJson.length <= MAX_SNAPSHOT_FIELD_CHARS) {
              snapshots.set(clientId, { json: compactJson, stripped: true });
            }
          }
        }
      }

      this.connAwarenessClocks.set(connection.id, tracked);
      this.connAwarenessSnapshots.set(connection.id, snapshots);
      const snapshotEntries = Array.from(snapshots.entries());
      const canPersistSnapshots =
        JSON.stringify(snapshotEntries).length <= MAX_SNAPSHOT_TOTAL_CHARS;
      connection.setState((prev: Record<string, unknown> | null) => ({
        ...(prev ?? {}),
        [CC_AWARENESS_CLOCKS_KEY]: Array.from(tracked.entries()),
        ...(canPersistSnapshots
          ? { [CC_AWARENESS_STATES_KEY]: snapshotEntries }
          : {}),
      }));
    } catch {
      // Ignore malformed frames; super.onMessage handles protocol errors
    }
    return explicitlyRemoved;
  }

  private broadcastAwarenessRemoval(
    entries: Array<{ clientId: number; clock: number }>,
    excludeConnection?: Connection
  ): void {
    if (entries.length === 0) return;
    const innerEnc = encoding.createEncoder();
    encoding.writeVarUint(innerEnc, entries.length);
    for (const { clientId, clock } of entries) {
      encoding.writeVarUint(innerEnc, clientId);
      encoding.writeVarUint(innerEnc, clock);
      encoding.writeVarString(innerEnc, "null");
    }

    const outerEnc = encoding.createEncoder();
    encoding.writeVarUint(outerEnc, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(outerEnc, encoding.toUint8Array(innerEnc));
    const packet = encoding.toUint8Array(outerEnc);

    for (const conn of this.getConnections()) {
      if (excludeConnection && conn.id === excludeConnection.id) continue;
      try {
        conn.send(packet);
      } catch {
        // Ignore closed sockets
      }
    }
  }

  private async ensureRoomCreatedAt(): Promise<number> {
    const existing = await this.ctx.storage.get<number>(ROOM_CREATED_AT_KEY);
    if (typeof existing === "number") {
      return existing;
    }
    const now = Date.now();
    await this.ctx.storage.put(ROOM_CREATED_AT_KEY, now);
    return now;
  }

  private getMessageByteLength(message: WSMessage): number {
    if (typeof message === "string") {
      return TEXT_ENCODER.encode(message).byteLength;
    }
    return message.byteLength;
  }

  private async scheduleInactivityAlarm(force = false): Promise<void> {
    const now = Date.now();
    if (
      !force &&
      this.lastAlarmScheduledAt > 0 &&
      now - this.lastAlarmScheduledAt < ALARM_RESCHEDULE_THROTTLE_MS
    ) {
      return;
    }
    await this.ctx.storage.setAlarm(now + ROOM_TTL_MS);
    this.lastAlarmScheduledAt = now;
  }

  private getActiveSocketCount(): number {
    let count = 0;
    for (const _conn of this.getConnections()) {
      count += 1;
    }
    if (count > 0) return count;
    const rawSockets = this.ctx.getWebSockets();
    for (const ws of rawSockets) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        count += 1;
      }
    }
    return count;
  }

  async onLoad(): Promise<Y.Doc | void> {
    const tableCheck = this.ctx.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'yjs_state'"
      )
      .toArray();
    if (tableCheck.length === 0) {
      return;
    }

    const rows = this.ctx.storage.sql
      .exec<PersistedDocRow>("SELECT state FROM yjs_state WHERE id = 1")
      .toArray();
    if (rows.length === 0) {
      return;
    }

    const rawState = rows[0].state;
    const bytes =
      rawState instanceof Uint8Array ? rawState : new Uint8Array(rawState);
    if (bytes.byteLength === 0) {
      return;
    }

    const doc = new Y.Doc({ gc: true });
    Y.applyUpdate(doc, bytes);
    return doc;
  }

  async onSave(): Promise<void> {
    if (this.isWiping) return;

    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS yjs_state (id INTEGER PRIMARY KEY CHECK (id = 1), state BLOB NOT NULL, updated_at INTEGER NOT NULL)"
    );
    const state = Y.encodeStateAsUpdate(this.document);
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO yjs_state (id, state, updated_at) VALUES (1, ?, ?)",
      state,
      Date.now()
    );
    await this.ensureRoomCreatedAt();
    await this.scheduleInactivityAlarm();
  }

  async onConnect(connection: Connection, ctx: ConnectionContext): Promise<void> {
    if (this.getActiveSocketCount() > MAX_ROOM_CONNECTIONS) {
      this.skipSaveOnCloseIds.add(connection.id);
      connection.close(1013, "Room connection limit reached");
      return;
    }
    this.rehydrateAwarenessFromConnections();
    await super.onConnect(connection, ctx);
    this.requestAwarenessFromPeers(connection);
    await this.ensureRoomCreatedAt();
    await this.scheduleInactivityAlarm(true);
  }

  async onMessage(connection: Connection, message: WSMessage): Promise<void> {
    if (this.getMessageByteLength(message) > MAX_WS_FRAME_BYTES) {
      connection.close(1009, "WebSocket frame exceeds maximum size");
      return;
    }
    this.rehydrateAwarenessFromConnections();
    const info = this.inspectBinaryMessageType(message);
    if (info?.msgType === MESSAGE_QUERY_AWARENESS) {
      this.sendExistingAwarenessTo(connection);
      this.requestAwarenessFromPeers(connection);
      await this.scheduleInactivityAlarm();
      return;
    }

    const explicitlyRemoved = this.recordAwarenessFrame(connection, message);
    await super.onMessage(connection, message);
    if (explicitlyRemoved.length > 0) {
      const stillPresent = explicitlyRemoved
        .map((e) => e.clientId)
        .filter((id) => this.document.awareness.states.has(id));
      if (stillPresent.length > 0) {
        awarenessProtocol.removeAwarenessStates(
          this.document.awareness,
          stillPresent,
          null
        );
      }
    }
    if (info?.msgType === MESSAGE_SYNC && info.syncSubType === 0) {
      this.sendExistingAwarenessTo(connection);
    }
    await this.scheduleInactivityAlarm();
  }

  async onClose(
    connection: Connection,
    code: number,
    reason: string,
    wasClean: boolean
  ): Promise<void> {
    const skipSaveOnClose = this.skipSaveOnCloseIds.delete(connection.id);
    const tracked = this.getPersistedAwarenessClocks(connection);
    this.connAwarenessClocks.delete(connection.id);
    this.connAwarenessSnapshots.delete(connection.id);

    let ypsIds: number[] = [];
    try {
      const state = connection.state as Record<string, unknown> | null;
      const rawIds = state?.[YPS_AWARENESS_IDS_KEY];
      if (Array.isArray(rawIds)) {
        ypsIds = rawIds.filter((id): id is number => typeof id === "number");
      }
    } catch {
      ypsIds = [];
    }

    const allTrackedEntries = new Map<number, number>(tracked);
    for (const id of ypsIds) {
      if (!allTrackedEntries.has(id)) {
        const metaClock = this.document.awareness.meta.get(id)?.clock ?? 0;
        allTrackedEntries.set(id, metaClock);
      }
    }

    const handledBySuper = Array.from(allTrackedEntries.keys()).filter(
      (id) => ypsIds.includes(id) && this.document.awareness.states.has(id)
    );
    const missingForSuper = Array.from(allTrackedEntries.entries())
      .filter(([id]) => !handledBySuper.includes(id))
      .map(([clientId, lastClock]) => ({
        clientId,
        clock:
          Math.max(
            lastClock,
            this.document.awareness.meta.get(clientId)?.clock ?? 0
          ) + 1,
      }));

    await super.onClose(connection, code, reason, wasClean);

    if (missingForSuper.length > 0) {
      const remainingInDoc = missingForSuper
        .map((e) => e.clientId)
        .filter((id) => this.document.awareness.states.has(id));
      if (remainingInDoc.length > 0) {
        awarenessProtocol.removeAwarenessStates(
          this.document.awareness,
          remainingInDoc,
          connection
        );
      }
      this.broadcastAwarenessRemoval(missingForSuper, connection);
    }

    if (!this.isWiping && !skipSaveOnClose) {
      await this.onSave();
      await this.scheduleInactivityAlarm(true);
    }
  }

  async onAlarm(): Promise<void> {
    const createdAt = await this.ctx.storage.get<number>(ROOM_CREATED_AT_KEY);
    const expiredMaxLifetime =
      typeof createdAt === "number" &&
      Date.now() - createdAt >= MAX_ROOM_LIFETIME_MS;

    if (!expiredMaxLifetime && this.getActiveSocketCount() > 0) {
      await this.scheduleInactivityAlarm(true);
      return;
    }

    this.isWiping = true;
    try {
      if (expiredMaxLifetime) {
        for (const conn of this.getConnections()) {
          this.skipSaveOnCloseIds.add(conn.id);
          try {
            conn.close(1000, "Maximum demo room duration reached");
          } catch {
            // Ignore already-closed sockets
          }
        }
        for (const ws of this.ctx.getWebSockets()) {
          try {
            ws.close(1000, "Maximum demo room duration reached");
          } catch {
            // Ignore already-closed sockets
          }
        }
      }

      await this.ctx.storage.deleteAll();
      this.lastAlarmScheduledAt = 0;

      // Replace in-memory Y.Doc & Awareness so a resident DO starts completely clean
      const oldDoc = this.document;
      try {
        oldDoc.awareness.destroy();
      } catch {
        // Ignore cleanup errors on already-destroyed awareness
      }
      try {
        oldDoc.destroy();
      } catch {
        // Ignore cleanup errors on already-destroyed doc
      }

      const freshDoc = new Y.Doc({ gc: true }) as Y.Doc & {
        awareness: awarenessProtocol.Awareness;
      };
      const freshAwareness = new awarenessProtocol.Awareness(freshDoc);
      freshAwareness.setLocalState(null);
      const checkTimer = (
        freshAwareness as unknown as { _checkInterval?: ReturnType<typeof setInterval> }
      )._checkInterval;
      if (checkTimer !== undefined) {
        clearInterval(checkTimer);
      }
      freshDoc.awareness = freshAwareness;

      (
        this as unknown as {
          document: Y.Doc & { awareness: awarenessProtocol.Awareness };
        }
      ).document = freshDoc;

      // Re-run YServer.onStart() to rebind document/awareness/debounce listeners
      const proto = Object.getPrototypeOf(InterviewRoom.prototype) as {
        onStart?: () => Promise<void>;
      };
      if (typeof proto.onStart === "function") {
        await proto.onStart.call(this);
      }
    } finally {
      this.isWiping = false;
    }
  }
}
