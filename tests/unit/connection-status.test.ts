import { describe, expect, it } from "vitest";
import { deriveConnectionUiState } from "../../src/client/yjs/connection-status";

describe("deriveConnectionUiState", () => {
  it("reports Live when connected and synced with no close error", () => {
    expect(
      deriveConnectionUiState({
        wsStatus: "connected",
        isSynced: true,
        lastCloseCode: null,
        lastCloseReason: "",
      })
    ).toEqual({
      pillLabel: "Live",
      tone: "ok",
      bannerMessage: null,
      shouldStopReconnect: false,
      canManualRetry: false,
    });
  });

  it("reports Connecting while initial handshake is in flight", () => {
    const state = deriveConnectionUiState({
      wsStatus: "connecting",
      isSynced: false,
      lastCloseCode: null,
      lastCloseReason: "",
    });
    expect(state.pillLabel).toBe("Connecting…");
    expect(state.tone).toBe("warn");
    expect(state.shouldStopReconnect).toBe(false);
  });

  it("reports Reconnecting on unexpected disconnect (1006) without stopping reconnect", () => {
    const state = deriveConnectionUiState({
      wsStatus: "disconnected",
      isSynced: false,
      lastCloseCode: 1006,
      lastCloseReason: "",
    });
    expect(state.pillLabel).toBe("Reconnecting…");
    expect(state.tone).toBe("warn");
    expect(state.bannerMessage).toMatch(/reconnect/i);
    expect(state.shouldStopReconnect).toBe(false);
  });

  it("stops reconnect and offers manual retry when room is full (1013)", () => {
    const state = deriveConnectionUiState({
      wsStatus: "disconnected",
      isSynced: false,
      lastCloseCode: 1013,
      lastCloseReason: "Room connection limit reached",
    });
    expect(state.pillLabel).toBe("Room full");
    expect(state.tone).toBe("error");
    expect(state.bannerMessage).toContain("16");
    expect(state.shouldStopReconnect).toBe(true);
    expect(state.canManualRetry).toBe(true);
  });

  it("surfaces 512 KB frame limit warning (1009) while allowing reconnect", () => {
    const state = deriveConnectionUiState({
      wsStatus: "disconnected",
      isSynced: false,
      lastCloseCode: 1009,
      lastCloseReason: "WebSocket frame exceeds maximum size",
    });
    expect(state.tone).toBe("warn");
    expect(state.bannerMessage).toContain("512 KB");
    expect(state.shouldStopReconnect).toBe(false);
  });

  it("stops reconnect and prompts export when 12h session limit closes socket (1000)", () => {
    const state = deriveConnectionUiState({
      wsStatus: "disconnected",
      isSynced: false,
      lastCloseCode: 1000,
      lastCloseReason: "Maximum demo room duration reached",
    });
    expect(state.pillLabel).toBe("Session expired");
    expect(state.tone).toBe("error");
    expect(state.bannerMessage).toMatch(/export/i);
    expect(state.shouldStopReconnect).toBe(true);
  });
});
