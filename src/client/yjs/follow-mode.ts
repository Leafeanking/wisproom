import type { Awareness } from "y-protocols/awareness";
import type { AwarenessUser, AwarenessViewport } from "../../shared/contracts";

export type LocalInteractionReason =
  | "tab-switch"
  | "manual-scroll"
  | "editor-focus";

export interface FollowModeCallbacks {
  onSyncViewport: (target: {
    activeFileId: string;
    scrollTopLine: number;
  }) => void;
  onDetach?: (reason: string) => void;
}

interface AwarenessClientState {
  user?: AwarenessUser;
  viewport?: AwarenessViewport;
}

export class FollowModeController {
  private readonly awareness: Awareness;
  private readonly callbacks: FollowModeCallbacks;
  private followingClientId: number | null = null;
  private lastSyncedFileId: string | null = null;
  private lastSyncedScrollLine: number | null = null;
  private destroyed = false;

  private readonly handleAwarenessChange = (): void => {
    if (this.destroyed || this.followingClientId === null) return;
    const state = this.awareness.getStates().get(this.followingClientId) as
      | AwarenessClientState
      | undefined;
    if (!state || !state.user) {
      this.unfollow();
      this.callbacks.onDetach?.("peer-disconnected");
      return;
    }
    this.syncFromTarget(this.followingClientId);
  };

  constructor(awareness: Awareness, callbacks: FollowModeCallbacks) {
    this.awareness = awareness;
    this.callbacks = callbacks;
    this.awareness.on("change", this.handleAwarenessChange);
  }

  private syncFromTarget(targetClientId: number): void {
    const state = this.awareness.getStates().get(targetClientId) as
      | AwarenessClientState
      | undefined;
    const viewport = state?.viewport;
    if (!viewport?.activeFileId) return;

    const scrollTopLine =
      typeof viewport.scrollTopLine === "number" ? viewport.scrollTopLine : 1;

    if (
      this.lastSyncedFileId === viewport.activeFileId &&
      this.lastSyncedScrollLine === scrollTopLine
    ) {
      return;
    }

    this.lastSyncedFileId = viewport.activeFileId;
    this.lastSyncedScrollLine = scrollTopLine;
    this.callbacks.onSyncViewport({
      activeFileId: viewport.activeFileId,
      scrollTopLine,
    });
  }

  getFilePresence(): Map<string, AwarenessUser[]> {
    const presence = new Map<string, AwarenessUser[]>();
    for (const [clientId, rawState] of this.awareness.getStates().entries()) {
      const state = rawState as AwarenessClientState | undefined;
      const user = state?.user;
      const fileId = state?.viewport?.activeFileId;
      if (!user || !fileId) continue;

      const list = presence.get(fileId) ?? [];
      list.push({
        name: user.name,
        color: user.color,
        clientId: typeof user.clientId === "number" ? user.clientId : clientId,
      });
      presence.set(fileId, list);
    }
    return presence;
  }

  follow(targetClientId: number): void {
    this.followingClientId = targetClientId;
    this.lastSyncedFileId = null;
    this.lastSyncedScrollLine = null;
    this.syncFromTarget(targetClientId);
  }

  unfollow(): void {
    this.followingClientId = null;
    this.lastSyncedFileId = null;
    this.lastSyncedScrollLine = null;
  }

  getFollowingClientId(): number | null {
    return this.followingClientId;
  }

  notifyLocalInteraction(reason: LocalInteractionReason): void {
    if (this.followingClientId === null) return;
    this.unfollow();
    this.callbacks.onDetach?.(reason);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.unfollow();
    this.awareness.off("change", this.handleAwarenessChange);
  }
}
