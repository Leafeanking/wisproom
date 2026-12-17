import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  NotImplementedError,
  type AiMessageRecord,
} from "../../shared/contracts";

export class TabRelayController {
  constructor(_params: {
    ydoc: Y.Doc;
    awareness: Awareness;
    executeTurn: (msg: AiMessageRecord, signal: AbortSignal) => Promise<void>;
  }) {}

  enableRelay(_budget?: number): void {
    throw new NotImplementedError("TabRelayController.enableRelay");
  }

  revokeRelay(): void {
    throw new NotImplementedError("TabRelayController.revokeRelay");
  }

  isRelayEnabled(): boolean {
    throw new NotImplementedError("TabRelayController.isRelayEnabled");
  }

  getRemainingRequests(): number {
    throw new NotImplementedError("TabRelayController.getRemainingRequests");
  }

  destroy(): void {
    throw new NotImplementedError("TabRelayController.destroy");
  }
}
