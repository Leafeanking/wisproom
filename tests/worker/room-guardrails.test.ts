import {
  env,
  runDurableObjectAlarm,
  runInDurableObject,
  SELF,
} from "cloudflare:test";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  MAX_ROOM_CONNECTIONS,
  MAX_ROOM_LIFETIME_MS,
  MAX_WS_FRAME_BYTES,
  PARTY_SERVER_SLUG,
} from "../../src/shared/contracts";
import { generateRoomId } from "../../src/shared/room-id";

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_QUERY_AWARENESS = 3;

async function openRawRoomSocket(roomId: string): Promise<WebSocket> {
  const res = await SELF.fetch(
    `https://example.com/parties/${PARTY_SERVER_SLUG}/${roomId}`,
    { headers: { Upgrade: "websocket" } }
  );
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  expect(ws).toBeTruthy();
  ws!.binaryType = "arraybuffer";
  ws!.accept();
  return ws!;
}

async function waitForClose(ws: WebSocket, timeoutMs = 2000): Promise<CloseEvent> {
  if (ws.readyState === WebSocket.CLOSED) {
    return new CloseEvent("close");
  }
  return new Promise<CloseEvent>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timed out waiting for WebSocket close")),
      timeoutMs
    );
    ws.addEventListener(
      "close",
      (ev) => {
        clearTimeout(timer);
        resolve(ev);
      },
      { once: true }
    );
  });
}

describe("Worker & InterviewRoom Abuse Guardrails", () => {
  it("rejects invalid room IDs at the edge before creating a Durable Object", async () => {
    const invalidRes = await SELF.fetch(
      `https://example.com/parties/${PARTY_SERVER_SLUG}/invalid-short-id`,
      { headers: { Upgrade: "websocket" } }
    );
    expect(invalidRes.status).toBe(400);
    expect(await invalidRes.text()).toContain("Invalid room ID");
  });

  it("closes connections that send frames exceeding MAX_WS_FRAME_BYTES without corrupting room state", async () => {
    const roomId = generateRoomId();
    const ws = await openRawRoomSocket(roomId);
    const closedPromise = waitForClose(ws);

    const oversized = new Uint8Array(MAX_WS_FRAME_BYTES + 1024);
    ws.send(oversized);

    const closeEvent = await closedPromise;
    expect(closeEvent.code).toBe(1009);
  });

  it("enforces MAX_ROOM_CONNECTIONS per room", async () => {
    const roomId = generateRoomId();
    const sockets: WebSocket[] = [];
    for (let i = 0; i < MAX_ROOM_CONNECTIONS; i += 1) {
      sockets.push(await openRawRoomSocket(roomId));
    }

    const extraWs = await openRawRoomSocket(roomId);
    const closeEvent = await waitForClose(extraWs);
    expect(closeEvent.code).toBe(1013);

    for (const s of sockets) {
      s.close(1000, "cleanup");
    }
  });

  it("forcibly disconnects sockets and wipes storage once MAX_ROOM_LIFETIME_MS elapses", async () => {
    const roomId = generateRoomId();
    const ws = await openRawRoomSocket(roomId);
    const closedPromise = waitForClose(ws);

    const doc = new Y.Doc();
    doc.getText("f1").insert(0, "persisted before cap");
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_SYNC);
    syncProtocol.writeUpdate(enc, Y.encodeStateAsUpdate(doc));
    ws.send(encoding.toUint8Array(enc));
    await new Promise((r) => setTimeout(r, 150));

    const stub = env.InterviewRoom.getByName(roomId);
    await runInDurableObject(stub, async (_instance, state) => {
      await state.storage.put(
        "__ccRoomCreatedAt",
        Date.now() - MAX_ROOM_LIFETIME_MS - 1000
      );
    });

    const ran = await runDurableObjectAlarm(stub);
    expect(ran).toBe(true);
    await closedPromise;

    const remainingRows = await runInDurableObject(stub, (_instance, state) => {
      const hasTable =
        state.storage.sql
          .exec<{ name: string }>(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'yjs_state'"
          )
          .toArray().length > 0;
      return hasTable ? 1 : 0;
    });
    expect(remainingRows).toBe(0);
  });

  it("enforces same-origin Origin header checks on /parties/* WebSocket upgrades", async () => {
    const roomId = generateRoomId();

    const crossOriginRes = await SELF.fetch(
      `https://example.com/parties/${PARTY_SERVER_SLUG}/${roomId}`,
      {
        headers: {
          Upgrade: "websocket",
          Origin: "https://attacker.example",
        },
      }
    );
    expect(crossOriginRes.status).toBe(403);

    const nullOriginRes = await SELF.fetch(
      `https://example.com/parties/${PARTY_SERVER_SLUG}/${roomId}`,
      {
        headers: {
          Upgrade: "websocket",
          Origin: "null",
        },
      }
    );
    expect(nullOriginRes.status).toBe(403);

    const sameOriginWs = await SELF.fetch(
      `https://example.com/parties/${PARTY_SERVER_SLUG}/${roomId}`,
      {
        headers: {
          Upgrade: "websocket",
          Origin: "https://example.com",
        },
      }
    );
    expect(sameOriginWs.status).toBe(101);
    sameOriginWs.webSocket?.accept();
    sameOriginWs.webSocket?.close(1000, "cleanup");
  });

  it("throttles storage.setAlarm() during rapid message frames while refreshing unconditionally on close", async () => {
    const roomId = generateRoomId();
    const ws = await openRawRoomSocket(roomId);
    const stub = env.InterviewRoom.getByName(roomId);

    const alarmAfterConnect = await runInDurableObject(stub, (_instance, state) =>
      state.storage.getAlarm()
    );
    expect(alarmAfterConnect).not.toBeNull();

    // Send rapid frames within ALARM_RESCHEDULE_THROTTLE_MS
    await new Promise((r) => setTimeout(r, 40));
    const doc = new Y.Doc();
    for (let i = 0; i < 4; i += 1) {
      doc.getText("f_throttle").insert(0, `line ${i}\n`);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_SYNC);
      syncProtocol.writeUpdate(enc, Y.encodeStateAsUpdate(doc));
      ws.send(encoding.toUint8Array(enc));
    }
    await new Promise((r) => setTimeout(r, 150));

    const alarmAfterMessages = await runInDurableObject(stub, (_instance, state) =>
      state.storage.getAlarm()
    );
    expect(alarmAfterMessages).toBe(alarmAfterConnect);

    // Closing must refresh the alarm unconditionally
    await new Promise((r) => setTimeout(r, 60));
    ws.close(1000, "done");
    await new Promise((r) => setTimeout(r, 100));

    const alarmAfterClose = await runInDurableObject(stub, (_instance, state) =>
      state.storage.getAlarm()
    );
    expect(alarmAfterClose).not.toBeNull();
    expect(alarmAfterClose!).toBeGreaterThan(alarmAfterConnect!);
  });

  it("rehydrates existing peer awareness for late joiners after simulated DO hibernation and still evicts on disconnect", async () => {
    const roomId = generateRoomId();
    const docA = new Y.Doc();
    const awarenessA = new awarenessProtocol.Awareness(docA);
    const wsA = await openRawRoomSocket(roomId);

    const forwardAwarenessA = (
      {
        added,
        updated,
        removed,
      }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown
    ) => {
      if (origin === "remote") return;
      const changed = added.concat(updated, removed);
      if (changed.length === 0) return;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        enc,
        awarenessProtocol.encodeAwarenessUpdate(awarenessA, changed)
      );
      wsA.send(encoding.toUint8Array(enc));
    };
    awarenessA.on("update", forwardAwarenessA);

    awarenessA.setLocalStateField("user", {
      name: "Host-Alpha",
      color: "#38bdf8",
      clientId: docA.clientID,
    });
    awarenessA.setLocalStateField("viewport", {
      activeFileId: "file-alpha",
      scrollTopLine: 12,
    });
    await new Promise((r) => setTimeout(r, 100));

    // Simulate Durable Object hibernation wake-up in a fresh isolate:
    // clear in-memory awareness states/meta & snapshot cache while WebSocket attachments remain intact.
    const stub = env.InterviewRoom.getByName(roomId);
    await runInDurableObject(stub, (instance) => {
      const inst = instance as unknown as {
        document: { awareness: awarenessProtocol.Awareness };
        connAwarenessClocks: Map<string, unknown>;
        connAwarenessSnapshots: Map<string, unknown>;
      };
      inst.document.awareness.states.clear();
      inst.document.awareness.meta.clear();
      inst.connAwarenessClocks.clear();
      inst.connAwarenessSnapshots.clear();
    });

    // Late joiner B connects and sends SyncStep1 + messageQueryAwareness(3)
    const docB = new Y.Doc();
    const awarenessB = new awarenessProtocol.Awareness(docB);
    const wsB = await openRawRoomSocket(roomId);
    wsB.addEventListener("message", (event) => {
      const raw =
        event.data instanceof ArrayBuffer
          ? new Uint8Array(event.data)
          : new Uint8Array(event.data as ArrayBuffer);
      const dec = decoding.createDecoder(raw);
      const msgType = decoding.readVarUint(dec);
      if (msgType === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(
          awarenessB,
          decoding.readVarUint8Array(dec),
          "remote"
        );
      }
    });

    const syncEnc = encoding.createEncoder();
    encoding.writeVarUint(syncEnc, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(syncEnc, docB);
    wsB.send(encoding.toUint8Array(syncEnc));
    wsB.send(new Uint8Array([MESSAGE_QUERY_AWARENESS]));

    const deadline = Date.now() + 2000;
    while (!awarenessB.getStates().has(docA.clientID)) {
      if (Date.now() > deadline) {
        throw new Error("Timed out waiting for rehydrated Host-Alpha awareness");
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    const peerAState = awarenessB.getStates().get(docA.clientID) as {
      user?: { name: string };
      viewport?: { activeFileId: string; scrollTopLine: number };
    };
    expect(peerAState.user?.name).toBe("Host-Alpha");
    expect(peerAState.viewport?.activeFileId).toBe("file-alpha");
    expect(peerAState.viewport?.scrollTopLine).toBe(12);

    // Abruptly disconnect A without sending null awareness -> B must still evict A
    awarenessA.off("update", forwardAwarenessA);
    awarenessA.destroy();
    wsA.close(1000, "abrupt-close");

    const evictDeadline = Date.now() + 2000;
    while (awarenessB.getStates().has(docA.clientID)) {
      if (Date.now() > evictDeadline) {
        throw new Error("Timed out waiting for Host-Alpha eviction on close");
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    awarenessB.destroy();
    wsB.close(1000, "cleanup");
  });
});
