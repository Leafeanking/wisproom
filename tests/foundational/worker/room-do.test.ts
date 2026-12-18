import {
  env,
  runDurableObjectAlarm,
  runInDurableObject,
  SELF,
} from "cloudflare:test";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  PARTY_SERVER_SLUG,
  ROOM_ID_LENGTH,
  ROOM_TTL_MS,
  ROOM_URL_REGEX,
} from "../../../src/shared/contracts";
import { generateRoomId, parseRoomPath } from "../../../src/shared/room-id";

const MESSAGE_SYNC = 0;

async function connectYjsRoomClient(roomId: string, doc: Y.Doc) {
  const res = await SELF.fetch(
    `https://example.com/parties/${PARTY_SERVER_SLUG}/${roomId}`,
    {
      headers: { Upgrade: "websocket" },
    }
  );
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  expect(ws).toBeTruthy();
  ws!.binaryType = "arraybuffer";
  ws!.accept();

  let synced = false;
  let resolveSync!: () => void;
  const syncedPromise = new Promise<void>((resolve) => {
    resolveSync = resolve;
  });

  const onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === "remote") return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_SYNC);
    syncProtocol.writeUpdate(enc, update);
    ws!.send(encoding.toUint8Array(enc));
  };
  doc.on("update", onDocUpdate);

  ws!.addEventListener("message", (event) => {
    const raw =
      event.data instanceof ArrayBuffer
        ? new Uint8Array(event.data)
        : typeof event.data === "string"
          ? null
          : new Uint8Array(event.data);
    if (!raw) return;

    const dec = decoding.createDecoder(raw);
    const msgType = decoding.readVarUint(dec);
    if (msgType === MESSAGE_SYNC) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_SYNC);
      const syncType = syncProtocol.readSyncMessage(dec, enc, doc, "remote");
      if (encoding.length(enc) > 1) {
        ws!.send(encoding.toUint8Array(enc));
      }
      if (
        syncType === syncProtocol.messageYjsSyncStep2 ||
        syncType === syncProtocol.messageYjsSyncStep1
      ) {
        if (!synced) {
          synced = true;
          resolveSync();
        }
      }
    }
  });

  // Initiate SyncStep1 from client side
  const initEnc = encoding.createEncoder();
  encoding.writeVarUint(initEnc, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(initEnc, doc);
  ws!.send(encoding.toUint8Array(initEnc));

  await Promise.race([
    syncedPromise,
    new Promise<void>((_, reject) =>
      setTimeout(() => reject(new Error("Timed out waiting for Yjs sync")), 3000)
    ),
  ]);

  return {
    ws: ws!,
    close: () => {
      doc.off("update", onDocUpdate);
      ws!.close(1000, "test-close");
    },
  };
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 3000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe("Cloudflare InterviewRoom Durable Object & 8-Hour TTL", () => {
  it("generates 21-char nanoid room IDs and parses /r/<nanoid> paths strictly", () => {
    const ids = new Set(Array.from({ length: 20 }, () => generateRoomId()));
    expect(ids.size).toBe(20);
    for (const id of ids) {
      expect(id).toHaveLength(ROOM_ID_LENGTH);
      expect(ROOM_URL_REGEX.test(`/r/${id}`)).toBe(true);
      expect(parseRoomPath(`/r/${id}`)).toBe(id);
    }

    expect(parseRoomPath("/")).toBeNull();
    expect(parseRoomPath("/r/too-short")).toBeNull();
    expect(parseRoomPath("/r/../../etc/passwd")).toBeNull();
  });

  it("synchronizes Y.Doc edits across WebSocket peers and isolates separate rooms", async () => {
    const roomA = generateRoomId();
    const roomB = generateRoomId();

    const docA1 = new Y.Doc();
    const docA2 = new Y.Doc();
    const docB1 = new Y.Doc();

    const cA1 = await connectYjsRoomClient(roomA, docA1);
    const cA2 = await connectYjsRoomClient(roomA, docA2);
    const cB1 = await connectYjsRoomClient(roomB, docB1);

    docA1.transact(() => {
      docA1.getMap("filesMeta").set("f1", {
        id: "f1",
        path: "main.py",
        language: "python",
        createdAt: 1,
      });
      docA1.getText("f1").insert(0, "print('roomA')\n");
    });

    await waitUntil(() => docA2.getText("f1").toString() === "print('roomA')\n");
    expect(docB1.getMap("filesMeta").size).toBe(0);
    expect(docB1.getText("f1").toString()).toBe("");

    cA1.close();
    cA2.close();
    cB1.close();
  });

  it("persists Y.Doc in SQLite DO storage for late joiners and wipes via 8-hour inactivity alarm only when idle", async () => {
    const roomId = generateRoomId();
    const doc1 = new Y.Doc();
    const c1 = await connectYjsRoomClient(roomId, doc1);

    doc1.transact(() => {
      doc1.getText("f_persist").insert(0, "const saved = true;\n");
    });
    // Allow debounce / sync frame to reach DO before closing
    await new Promise((r) => setTimeout(r, 150));
    c1.close();
    await new Promise((r) => setTimeout(r, 100));

    // Late joiner hydrates persisted state
    const doc2 = new Y.Doc();
    const c2 = await connectYjsRoomClient(roomId, doc2);
    await waitUntil(
      () => doc2.getText("f_persist").toString() === "const saved = true;\n"
    );

    const stub = env.InterviewRoom.getByName(roomId);
    const scheduledAlarm = await runInDurableObject(stub, (_instance, state) =>
      state.storage.getAlarm()
    );
    expect(scheduledAlarm).not.toBeNull();
    expect(scheduledAlarm!).toBeGreaterThan(Date.now() + ROOM_TTL_MS - 60_000);

    // Alarm firing while c2 is still connected must NOT wipe data
    const ranWhileActive = await runDurableObjectAlarm(stub);
    expect(ranWhileActive).toBe(true);

    const rescheduled = await runInDurableObject(stub, (_instance, state) =>
      state.storage.getAlarm()
    );
    expect(rescheduled).not.toBeNull();

    // Close all sockets, then run alarm -> storage.deleteAll() wipes room cleanly
    c2.close();
    await new Promise((r) => setTimeout(r, 100));

    const ranWhenIdle = await runDurableObjectAlarm(stub);
    expect(ranWhenIdle).toBe(true);

    const doc3 = new Y.Doc();
    const c3 = await connectYjsRoomClient(roomId, doc3);
    await new Promise((r) => setTimeout(r, 100));
    expect(doc3.getText("f_persist").toString()).toBe("");
    c3.close();
  });
});
