import { SELF } from "cloudflare:test";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { describe, expect, it, vi } from "vitest";
import { FollowModeController } from "../../../src/client/yjs/follow-mode";
import { PARTY_SERVER_SLUG } from "../../../src/shared/contracts";
import { generateRoomId } from "../../../src/shared/room-id";

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

async function connectFullRoomClient(roomId: string, doc: Y.Doc) {
  const awareness = new awarenessProtocol.Awareness(doc);
  const res = await SELF.fetch(
    `https://example.com/parties/${PARTY_SERVER_SLUG}/${roomId}`,
    { headers: { Upgrade: "websocket" } }
  );
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  ws.binaryType = "arraybuffer";
  ws.accept();

  let synced = false;
  let resolveSync!: () => void;
  const syncedPromise = new Promise<void>((resolve) => {
    resolveSync = resolve;
  });

  const onAwarenessUpdate = (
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
      awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
    );
    ws.send(encoding.toUint8Array(enc));
  };
  awareness.on("update", onAwarenessUpdate);

  ws.addEventListener("message", (event) => {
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
        ws.send(encoding.toUint8Array(enc));
      }
      if (
        (syncType === syncProtocol.messageYjsSyncStep2 ||
          syncType === syncProtocol.messageYjsSyncStep1) &&
        !synced
      ) {
        synced = true;
        resolveSync();
      }
    } else if (msgType === MESSAGE_AWARENESS) {
      const bytes = decoding.readVarUint8Array(dec);
      awarenessProtocol.applyAwarenessUpdate(awareness, bytes, "remote");
    }
  });

  const initEnc = encoding.createEncoder();
  encoding.writeVarUint(initEnc, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(initEnc, doc);
  ws.send(encoding.toUint8Array(initEnc));
  await syncedPromise;

  return {
    awareness,
    abruptClose: () => {
      awareness.off("update", onAwarenessUpdate);
      awareness.destroy();
      ws.close(1000, "abrupt-tab-close");
    },
  };
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 2000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for awareness cleanup");
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe("InterviewRoom Awareness Eviction & Follow Detach on Peer Disconnect", () => {
  it("evicts remote peer awareness state immediately when a WebSocket closes without client-side null broadcast and detaches Follow Mode", async () => {
    const roomId = generateRoomId();
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const clientA = await connectFullRoomClient(roomId, docA);
    const clientB = await connectFullRoomClient(roomId, docB);

    clientA.awareness.setLocalStateField("user", {
      name: "Peer-A",
      color: "#38bdf8",
      clientId: docA.clientID,
    });
    clientB.awareness.setLocalStateField("user", {
      name: "Peer-B",
      color: "#34d399",
      clientId: docB.clientID,
    });
    clientB.awareness.setLocalStateField("viewport", {
      activeFileId: "file-1",
      scrollTopLine: 10,
    });

    await waitUntil(() => clientA.awareness.getStates().has(docB.clientID));

    const onDetach = vi.fn();
    const followCtrl = new FollowModeController(clientA.awareness, {
      onSyncViewport: () => {},
      onDetach,
    });
    followCtrl.follow(docB.clientID);
    expect(followCtrl.getFollowingClientId()).toBe(docB.clientID);

    // Abruptly close B without sending a null awareness update from B
    clientB.abruptClose();

    await waitUntil(() => !clientA.awareness.getStates().has(docB.clientID), 1500);
    expect(followCtrl.getFollowingClientId()).toBeNull();
    expect(onDetach).toHaveBeenCalledWith("peer-disconnected");

    followCtrl.destroy();
    clientA.abruptClose();
  });
});
