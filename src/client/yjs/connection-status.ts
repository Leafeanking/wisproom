export type WsConnectionStatus = "connecting" | "connected" | "disconnected";

export interface ConnectionUiInput {
  wsStatus: WsConnectionStatus;
  isSynced: boolean;
  lastCloseCode: number | null;
  lastCloseReason: string;
}

export interface ConnectionUiState {
  pillLabel: string;
  tone: "ok" | "warn" | "error";
  bannerMessage: string | null;
  shouldStopReconnect: boolean;
  canManualRetry: boolean;
}

export function deriveConnectionUiState(
  input: ConnectionUiInput
): ConnectionUiState {
  const { wsStatus, isSynced, lastCloseCode, lastCloseReason } = input;

  if (lastCloseCode === 1013) {
    return {
      pillLabel: "Room full",
      tone: "error",
      bannerMessage:
        "Room is full (16-connection limit reached). Sync is paused until a slot frees up.",
      shouldStopReconnect: true,
      canManualRetry: true,
    };
  }

  if (
    lastCloseCode === 1000 &&
    /maximum demo room duration reached/i.test(lastCloseReason)
  ) {
    return {
      pillLabel: "Session expired",
      tone: "error",
      bannerMessage:
        "This 12-hour demo room session has expired and server state was purged. Export your workspace (.md or .zip) before leaving.",
      shouldStopReconnect: true,
      canManualRetry: false,
    };
  }

  if (lastCloseCode === 1009) {
    return {
      pillLabel: wsStatus === "connected" ? "Live" : "Reconnecting…",
      tone: "warn",
      bannerMessage:
        "An edit or payload exceeded the 512 KB WebSocket frame limit and was rejected. Keep individual updates under 512 KB.",
      shouldStopReconnect: false,
      canManualRetry: false,
    };
  }

  if (wsStatus === "connected") {
    return {
      pillLabel: isSynced ? "Live" : "Syncing…",
      tone: isSynced ? "ok" : "warn",
      bannerMessage: null,
      shouldStopReconnect: false,
      canManualRetry: false,
    };
  }

  if (wsStatus === "disconnected") {
    return {
      pillLabel: "Reconnecting…",
      tone: "warn",
      bannerMessage:
        "Disconnected from room sync. Attempting to reconnect — local edits may not reach peers yet.",
      shouldStopReconnect: false,
      canManualRetry: true,
    };
  }

  return {
    pillLabel: "Connecting…",
    tone: "warn",
    bannerMessage: null,
    shouldStopReconnect: false,
    canManualRetry: false,
  };
}
