import type { Awareness } from "y-protocols/awareness";
import { NotImplementedError, type AwarenessUser } from "../../shared/contracts";

export type LocalInteractionReason =
  | "tab-switch"
  | "manual-scroll"
  | "editor-focus";

export interface FollowModeCallbacks {
  onSyncViewport: (target: { activeFileId: string; scrollTopLine: number }) => void;
  onDetach?: (reason: string) => void;
}

export class FollowModeController {
  constructor(_awareness: Awareness, _callbacks: FollowModeCallbacks) {}

  getFilePresence(): Map<string, AwarenessUser[]> {
    throw new NotImplementedError("FollowModeController.getFilePresence");
  }

  follow(_targetClientId: number): void {
    throw new NotImplementedError("FollowModeController.follow");
  }

  unfollow(): void {
    throw new NotImplementedError("FollowModeController.unfollow");
  }

  getFollowingClientId(): number | null {
    throw new NotImplementedError("FollowModeController.getFollowingClientId");
  }

  notifyLocalInteraction(_reason: LocalInteractionReason): void {
    throw new NotImplementedError("FollowModeController.notifyLocalInteraction");
  }

  destroy(): void {
    throw new NotImplementedError("FollowModeController.destroy");
  }
}
