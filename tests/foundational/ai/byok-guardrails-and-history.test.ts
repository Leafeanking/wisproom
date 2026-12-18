import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAgentSystemPrompt,
  runAgentTurn,
} from "../../../src/client/ai/agent-loop";
import { testProviderConnectivity } from "../../../src/client/ai/models";
import {
  clearVault,
  executeVaultFetch,
  getVaultMetadata,
  setVaultCredentials,
} from "../../../src/client/vault/key-vault";
import { createWorkspaceDoc } from "../../../src/client/yjs/doc-store";
import {
  EndpointPinningError,
  VaultLockedError,
} from "../../../src/shared/contracts";

function makeChunkedStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe("BYOK Guardrails, Reasoning Models & Multi-Turn Agent History", () => {
  beforeEach(() => {
    clearVault();
  });

  afterEach(() => {
    clearVault();
    vi.restoreAllMocks();
  });

  it("rejects empty API keys and mismatched baseUrl origins on built-in cloud providers while permitting local/custom keyless providers", () => {
    for (const provider of [
      "openai",
      "openrouter",
      "gemini",
      "anthropic",
    ] as const) {
      const validUrl =
        provider === "openai"
          ? "https://api.openai.com/v1"
          : provider === "openrouter"
            ? "https://openrouter.ai/api/v1"
            : provider === "gemini"
              ? "https://generativelanguage.googleapis.com/v1beta/openai"
              : "https://api.anthropic.com/v1";

      expect(() =>
        setVaultCredentials({
          key: "   ",
          provider,
          baseUrl: validUrl,
          model: "test-model",
        })
      ).toThrow(VaultLockedError);

      expect(() =>
        setVaultCredentials({
          key: "sk-valid-123",
          provider,
          baseUrl: "https://evil.example.com/v1",
          model: "test-model",
        })
      ).toThrow(EndpointPinningError);
    }

    // Local Ollama & Custom OpenAI-Compatible endpoints may operate without an API key
    setVaultCredentials({
      key: "",
      provider: "custom",
      baseUrl: "http://127.0.0.1:8888/v1",
      model: "nokeepai/Qwen4-35B-A3B-Unbound-GGUF",
    });
    expect(getVaultMetadata()).toEqual({
      provider: "custom",
      baseUrl: "http://127.0.0.1:8888/v1",
      model: "nokeepai/Qwen4-35B-A3B-Unbound-GGUF",
    });
  });

  it("recognizes reasoning_content on Test Connection when max_tokens exhausts before content", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "",
                reasoning_content: "Thinking through greeting response...",
              },
              finish_reason: "length",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const res = await testProviderConnectivity({
      provider: "custom",
      baseUrl: "http://127.0.0.1:8888/v1",
      model: "nokeepai/Qwen4-35B-A3B-Unbound-GGUF",
      apiKey: "sk-unsloth-test",
    });

    expect(res.reply).toContain("[Reasoning verified]");
    expect(res.reply).not.toBe("(Connected, empty reply)");
  });

  it("includes prior committed conversation turns and active file context, streams thinking state, handles abort, and surfaces CORS guidance", async () => {
    const prompt = buildAgentSystemPrompt("postgres", ["schema.sql", "query.sql"], {
      activeFilePath: "query.sql",
      entrypointPath: "query.sql",
    });
    expect(prompt).toContain("Active editor file: query.sql");
    expect(prompt).toContain("Execution entrypoint: query.sql");

    setVaultCredentials({
      key: "sk-history-test",
      provider: "custom",
      baseUrl: "http://127.0.0.1:8888/v1",
      model: "nokeepai/Qwen4-35B-A3B-Unbound-GGUF",
    });

    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    const ws = createWorkspaceDoc(ydoc);
    ws.seedTemplate("postgres");

    ws.enqueueAiPrompt({
      id: "u-1",
      authorClientId: ydoc.clientID,
      role: "user",
      prompt: "Explain schema.sql",
      status: "complete",
      createdAt: 1000,
    });
    ws.enqueueAiPrompt({
      id: "reply-u-1",
      authorClientId: ydoc.clientID,
      role: "assistant",
      content: "It defines the users table with 3 rows.",
      status: "complete",
      createdAt: 1001,
    });

    const u2 = {
      id: "u-2",
      authorClientId: ydoc.clientID,
      role: "user" as const,
      prompt: "How many rows are in it?",
      status: "complete" as const,
      createdAt: 2000,
    };
    ws.enqueueAiPrompt(u2);

    const observedThinking: boolean[] = [];
    awareness.on("change", () => {
      const stream = awareness.getLocalState()?.aiStream as
        | { isThinking?: boolean }
        | null
        | undefined;
      if (stream?.isThinking) {
        observedThinking.push(true);
      }
    });

    let capturedBody: { messages?: Array<{ role: string; content: string }> } | null =
      null;

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      async (_url, init) => {
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as typeof capturedBody;
        return new Response(
          makeChunkedStream([
            'data: {"choices":[{"delta":{"reasoning_content":"Checking prior answer..."}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"There are 3 rows."}}]}\n\n',
            "data: [DONE]\n\n",
          ]),
          { status: 200 }
        );
      }
    );

    const reply = await runAgentTurn({
      ydoc,
      awareness,
      messageId: "reply-u-2",
      prompt: "How many rows are in it?",
      vaultFetch: executeVaultFetch,
      metadata: getVaultMetadata()!,
      activeFilePath: "schema.sql",
      entrypointPath: "query.sql",
      excludeUserMessageId: u2.id,
      runCodeExecutor: async () => ({
        id: "exec-1",
        timestamp: Date.now(),
        template: "postgres",
        stdout: "",
        stderr: "",
        exitCode: 0,
        durationMs: 1,
      }),
    });

    expect(reply.status).toBe("complete");
    expect(reply.content).toBe("There are 3 rows.");
    expect(observedThinking.length).toBeGreaterThan(0);
    expect(capturedBody).not.toBeNull();
    const sentMessages = capturedBody!.messages!;
    expect(sentMessages[0].role).toBe("system");
    expect(sentMessages[0].content).toContain("Active editor file: schema.sql");
    expect(sentMessages.map((m) => [m.role, m.content])).toEqual([
      ["system", sentMessages[0].content],
      ["user", "Explain schema.sql"],
      ["assistant", "It defines the users table with 3 rows."],
      ["user", "How many rows are in it?"],
    ]);

    // Abort mid-stream marks record aborted
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    const aborted = await runAgentTurn({
      ydoc,
      awareness,
      messageId: "reply-u-3",
      prompt: "Cancel me",
      signal: abortCtrl.signal,
      vaultFetch: executeVaultFetch,
      metadata: getVaultMetadata()!,
      runCodeExecutor: async () => ({
        id: "exec-2",
        timestamp: Date.now(),
        template: "postgres",
        stdout: "",
        stderr: "",
        exitCode: 0,
        durationMs: 1,
      }),
    });
    expect(aborted.status).toBe("aborted");

    // TypeError("Failed to fetch") becomes an actionable CORS/network message
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new TypeError("Failed to fetch")
    );
    const corsError = await runAgentTurn({
      ydoc,
      awareness,
      messageId: "reply-u-4",
      prompt: "Hit CORS",
      vaultFetch: executeVaultFetch,
      metadata: getVaultMetadata()!,
      runCodeExecutor: async () => ({
        id: "exec-3",
        timestamp: Date.now(),
        template: "postgres",
        stdout: "",
        stderr: "",
        exitCode: 0,
        durationMs: 1,
      }),
    });
    expect(corsError.status).toBe("error");
    expect(corsError.errorMessage).toMatch(/CORS/i);
  });
});
