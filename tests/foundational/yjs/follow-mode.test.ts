import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import { describe, expect, it, vi } from "vitest";
import { FollowModeController } from "../../../src/client/yjs/follow-mode";

function syncAwareness(from: Awareness, to: Awareness) {
  const clients = Array.from(from.getStates().keys());
  applyAwarenessUpdate(to, encodeAwarenessUpdate(from, clients), "sync");
}

describe("Figma-Style Follow Mode & File Presence", () => {
  it("computes per-file presence avatars and tracks driver viewport on follow", () => {
    const docDriver = new Y.Doc();
    const docFollower = new Y.Doc();
    const awDriver = new Awareness(docDriver);
    const awFollower = new Awareness(docFollower);

    awDriver.setLocalStateField("user", {
      name: "Candidate",
      color: "#38bdf8",
      clientId: docDriver.clientID,
    });
    awDriver.setLocalStateField("viewport", {
      activeFileId: "file-1",
      scrollTopLine: 12,
      isDriving: true,
    });
    syncAwareness(awDriver, awFollower);

    const syncedTargets: Array<{ activeFileId: string; scrollTopLine: number }> = [];
    const controller = new FollowModeController(awFollower, {
      onSyncViewport: (target) => syncedTargets.push(target),
    });

    const presence = controller.getFilePresence();
    expect(presence.get("file-1")?.map((u) => u.name)).toEqual(["Candidate"]);

    controller.follow(docDriver.clientID);
    expect(controller.getFollowingClientId()).toBe(docDriver.clientID);
    expect(syncedTargets.at(-1)).toEqual({
      activeFileId: "file-1",
      scrollTopLine: 12,
    });

    // Driver switches file and scrolls
    awDriver.setLocalStateField("viewport", {
      activeFileId: "file-2",
      scrollTopLine: 48,
      isDriving: true,
    });
    syncAwareness(awDriver, awFollower);

    expect(syncedTargets.at(-1)).toEqual({
      activeFileId: "file-2",
      scrollTopLine: 48,
    });

    controller.destroy();
  });

  it("auto-detaches gracefully on tab-switch, manual-scroll, or editor-focus without mutating driver", () => {
    const docDriver = new Y.Doc();
    const docFollower = new Y.Doc();
    const awDriver = new Awareness(docDriver);
    const awFollower = new Awareness(docFollower);

    awDriver.setLocalStateField("user", {
      name: "Driver",
      color: "#f97316",
      clientId: docDriver.clientID,
    });
    awDriver.setLocalStateField("viewport", {
      activeFileId: "file-1",
      scrollTopLine: 5,
    });
    syncAwareness(awDriver, awFollower);

    const onSyncViewport = vi.fn();
    const onDetach = vi.fn();
    const controller = new FollowModeController(awFollower, {
      onSyncViewport,
      onDetach,
    });

    for (const reason of [
      "tab-switch",
      "manual-scroll",
      "editor-focus",
    ] as const) {
      controller.follow(docDriver.clientID);
      expect(controller.getFollowingClientId()).toBe(docDriver.clientID);

      controller.notifyLocalInteraction(reason);
      expect(controller.getFollowingClientId()).toBeNull();
      expect(onDetach).toHaveBeenLastCalledWith(reason);

      const callsBeforeDriverMove = onSyncViewport.mock.calls.length;
      awDriver.setLocalStateField("viewport", {
        activeFileId: "file-9",
        scrollTopLine: 99,
      });
      syncAwareness(awDriver, awFollower);
      expect(onSyncViewport.mock.calls.length).toBe(callsBeforeDriverMove);
    }

    // Driver viewport was never yanked by follower interactions
    expect(awDriver.getLocalState()?.viewport).toEqual({
      activeFileId: "file-9",
      scrollTopLine: 99,
    });

    // Re-engaging Follow snaps back to driver's latest state
    controller.follow(docDriver.clientID);
    expect(onSyncViewport).toHaveBeenLastCalledWith({
      activeFileId: "file-9",
      scrollTopLine: 99,
    });

    controller.destroy();
  });
});
