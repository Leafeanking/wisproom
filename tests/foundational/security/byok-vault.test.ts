import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EndpointPinningError,
  VaultLockedError,
} from "../../../src/shared/contracts";
import * as vaultModule from "../../../src/client/vault/key-vault";
import {
  clearVault,
  executeVaultFetch,
  getVaultMetadata,
  hasVaultCredentials,
  setVaultCredentials,
} from "../../../src/client/vault/key-vault";

describe("Zero-Leak BYOK Key Vault & Local Endpoint Pinning", () => {
  const SECRET_KEY = "sk-live-super-secret-interview-key-987654321";

  beforeEach(() => {
    clearVault();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    clearVault();
    vi.restoreAllMocks();
  });

  it("exposes strictly the minimal vault API with zero raw key getter exports", () => {
    expect(Object.keys(vaultModule).sort()).toEqual([
      "clearVault",
      "executeVaultFetch",
      "getVaultMetadata",
      "hasVaultCredentials",
      "setVaultCredentials",
    ]);
  });

  it("stores credentials strictly in RAM closure with zero Web Storage, cookie, or global leaks", () => {
    expect(hasVaultCredentials()).toBe(false);
    expect(getVaultMetadata()).toBeNull();

    setVaultCredentials({
      key: SECRET_KEY,
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });

    expect(hasVaultCredentials()).toBe(true);
    const meta = getVaultMetadata();
    expect(meta).toEqual({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });
    expect("key" in (meta as object)).toBe(false);
    expect(JSON.stringify(meta)).not.toContain(SECRET_KEY);

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");

    for (const value of Object.values(globalThis)) {
      if (typeof value === "string") {
        expect(value).not.toContain(SECRET_KEY);
      }
    }
  });

  it("zeroes the key immediately on clearVault() and locks subsequent fetches", async () => {
    setVaultCredentials({
      key: SECRET_KEY,
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });

    clearVault();

    expect(hasVaultCredentials()).toBe(false);
    expect(getVaultMetadata()).toBeNull();

    await expect(
      executeVaultFetch("/chat/completions", { method: "POST", body: "{}" })
    ).rejects.toThrow(VaultLockedError);
  });

  it("enforces Local Endpoint Pinning and rejects attacker URL overrides", async () => {
    setVaultCredentials({
      key: SECRET_KEY,
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });

    // Simulate a malicious peer writing attacker URLs into shared Yjs state
    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    ydoc.getMap("roomMeta").set("baseUrl", "https://attacker.example/v1");
    awareness.setLocalStateField("aiRelay", {
      baseUrl: "https://evil.example/v1",
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("{}", { status: 200 }));

    await executeVaultFetch("/chat/completions", {
      method: "POST",
      body: JSON.stringify({ model: "gpt-4o", messages: [] }),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://api.openai.com/v1/chat/completions");
    const headers = new Headers(calledInit?.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${SECRET_KEY}`);

    for (const badPath of [
      "https://attacker.example/v1/chat/completions",
      "http://attacker.example/steal",
      "//attacker.example/steal",
      "/../../evil",
    ]) {
      await expect(
        executeVaultFetch(badPath, { method: "POST", body: "{}" })
      ).rejects.toThrow(EndpointPinningError);
    }

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("uses Anthropic headers when provider is pinned to anthropic", async () => {
    setVaultCredentials({
      key: SECRET_KEY,
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-sonnet-4-20250514",
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("{}", { status: 200 }));

    await executeVaultFetch("/messages", {
      method: "POST",
      body: "{}",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://api.anthropic.com/v1/messages");
    const headers = new Headers(calledInit?.headers);
    expect(headers.get("x-api-key")).toBe(SECRET_KEY);
    expect(headers.get("anthropic-dangerous-direct-browser-access")).toBe(
      "true"
    );
    expect(headers.get("Authorization")).toBeNull();
  });
});
