import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  DEFAULT_RELAY_MAX_REQUESTS,
  type AiMessageRecord,
  type AwarenessAiRelay,
} from "../../shared/contracts";

export class TabRelayController {
  private readonly ydoc: Y.Doc;
  private readonly awareness: Awareness;
  private readonly executeTurn: (
    msg: AiMessageRecord,
    signal: AbortSignal
  ) => Promise<void>;
  private readonly aiMessages: Y.Array<AiMessageRecord>;
  private readonly aiRelayState: Y.Map<number>;

  private enabled = false;
  private remainingRequests = 0;
  private destroyed = false;
  private readonly claimedIds = new Set<string>();
  private readonly activeControllers = new Set<AbortController>();

  private readonly handleMessagesUpdate = (): void => {
    this.processPendingMessages();
  };

  constructor(params: {
    ydoc: Y.Doc;
    awareness: Awareness;
    executeTurn: (msg: AiMessageRecord, signal: AbortSignal) => Promise<void>;
  }) {
    this.ydoc = params.ydoc;
    this.awareness = params.awareness;
    this.executeTurn = params.executeTurn;
    this.aiMessages = this.ydoc.getArray<AiMessageRecord>("aiMessages");
    this.aiRelayState = this.ydoc.getMap<number>("aiRelayState");
    this.aiMessages.observe(this.handleMessagesUpdate);
  }

  private publishAwareness(): void {
    const state: AwarenessAiRelay = {
      relayEnabled: this.enabled,
      remainingRequests: this.remainingRequests,
      ...(this.enabled ? { hostClientId: this.ydoc.clientID } : {}),
    };
    this.awareness.setLocalStateField("aiRelay", state);
  }

  private finalizeClaimedMessage(
    messageId: string,
    status: "complete" | "error" | "aborted",
    errorMessage?: string
  ): void {
    this.ydoc.transact(() => {
      const latest = this.aiMessages.toArray();
      const idx = latest.findIndex(
        (item) => item.id === messageId && item.status === "claimed"
      );
      if (idx >= 0) {
        this.aiMessages.delete(idx, 1);
        this.aiMessages.insert(idx, [
          {
            ...latest[idx],
            status,
            completedAt: Date.now(),
            ...(errorMessage ? { errorMessage } : {}),
          },
        ]);
      }
    });
  }

  private processPendingMessages(): void {
    if (this.destroyed || !this.enabled || this.remainingRequests <= 0) {
      return;
    }

    const activeHost = this.aiRelayState.get("hostClientId");
    if (activeHost !== undefined && activeHost !== this.ydoc.clientID) {
      return;
    }

    const current = this.aiMessages.toArray();
    for (let i = 0; i < current.length; i += 1) {
      if (!this.enabled || this.remainingRequests <= 0) break;

      const msg = current[i];
      if (msg.role !== "user" || msg.status !== "pending") {
        continue;
      }
      if (this.claimedIds.has(msg.id)) {
        continue;
      }

      this.claimedIds.add(msg.id);
      const claimedMsg: AiMessageRecord = {
        ...msg,
        status: "claimed",
        claimedBy: this.ydoc.clientID,
      };

      this.ydoc.transact(() => {
        const latest = this.aiMessages.toArray();
        const idx = latest.findIndex(
          (item) => item.id === msg.id && item.status === "pending"
        );
        if (idx >= 0) {
          this.aiMessages.delete(idx, 1);
          this.aiMessages.insert(idx, [claimedMsg]);
          this.remainingRequests = Math.max(0, this.remainingRequests - 1);
        }
      });

      this.publishAwareness();

      const controller = new AbortController();
      this.activeControllers.add(controller);

      void this.executeTurn(claimedMsg, controller.signal)
        .then(() => {
          if (controller.signal.aborted) {
            this.finalizeClaimedMessage(claimedMsg.id, "aborted");
            return;
          }
          const reply = this.aiMessages
            .toArray()
            .find((m) => m.id === `reply-${claimedMsg.id}`);
          if (reply?.status === "error") {
            this.finalizeClaimedMessage(
              claimedMsg.id,
              "error",
              reply.errorMessage
            );
          } else if (reply?.status === "aborted") {
            this.finalizeClaimedMessage(claimedMsg.id, "aborted");
          } else {
            this.finalizeClaimedMessage(claimedMsg.id, "complete");
          }
        })
        .catch((err) => {
          const isAbort =
            controller.signal.aborted ||
            (err instanceof Error && err.name === "AbortError");
          this.finalizeClaimedMessage(
            claimedMsg.id,
            isAbort ? "aborted" : "error",
            isAbort
              ? undefined
              : err instanceof Error
                ? err.message
                : String(err)
          );
        })
        .finally(() => {
          this.activeControllers.delete(controller);
        });
    }
  }

  enableRelay(budget = DEFAULT_RELAY_MAX_REQUESTS): void {
    if (this.destroyed) return;
    this.enabled = true;
    this.remainingRequests = Math.max(0, Math.floor(budget));
    this.ydoc.transact(() => {
      this.aiRelayState.set("hostClientId", this.ydoc.clientID);
    });
    this.publishAwareness();
    this.processPendingMessages();
  }

  abortActiveTurns(): void {
    for (const controller of this.activeControllers) {
      controller.abort();
    }
    this.activeControllers.clear();

    this.ydoc.transact(() => {
      const latest = this.aiMessages.toArray();
      for (let i = 0; i < latest.length; i += 1) {
        const item = latest[i];
        if (
          item.role === "user" &&
          item.status === "claimed" &&
          item.claimedBy === this.ydoc.clientID
        ) {
          this.aiMessages.delete(i, 1);
          this.aiMessages.insert(i, [
            {
              ...item,
              status: "aborted",
              completedAt: Date.now(),
            },
          ]);
        }
      }
    });
  }

  revokeRelay(): void {
    this.enabled = false;
    this.remainingRequests = 0;

    this.abortActiveTurns();

    if (this.aiRelayState.get("hostClientId") === this.ydoc.clientID) {
      this.ydoc.transact(() => {
        this.aiRelayState.delete("hostClientId");
      });
    }

    this.publishAwareness();
  }

  isRelayEnabled(): boolean {
    return this.enabled;
  }

  getRemainingRequests(): number {
    return this.remainingRequests;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.revokeRelay();
    this.destroyed = true;
    this.aiMessages.unobserve(this.handleMessagesUpdate);
  }
}
