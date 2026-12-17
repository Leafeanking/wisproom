import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSseStream } from "../../../src/client/ai/sse-parser";
import { streamProviderCompletion } from "../../../src/client/ai/providers";
import {
  buildAgentSystemPrompt,
  getWorkspaceToolDefinitions,
  runAgentTurn,
} from "../../../src/client/ai/agent-loop";
import { TabRelayController } from "../../../src/client/ai/tab-relay";
import { createWorkspaceDoc } from "../../../src/client/yjs/doc-store";
import {
  clearVault,
  executeVaultFetch,
  getVaultMetadata,
  setVaultCredentials,
} from "../../../src/client/vault/key-vault";
import type { AiMessageRecord } from "../../../src/shared/contracts";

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

describe("BYOK SSE Provider Adapters, Scoped Agent Loop & Tab Relay", () => {
  afterEach(() => {
    clearVault();
    vi.restoreAllMocks();
  });

  it("parses chunk-split SSE streams and terminates cleanly on [DONE]", async () => {
    const stream = makeChunkedStream([
      ": keep-alive\n\n",
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n',
      "\n",
      'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
      "data: [DONE]\n\n",
    ]);

    const events = [];
    for await (const ev of parseSseStream(stream)) {
      events.push(ev);
    }

    expect(events.map((e) => e.data)).toEqual([
      '{"choices":[{"delta":{"content":"Hel"}}]}',
      '{"choices":[{"delta":{"content":"lo"}}]}',
      "[DONE]",
    ]);
  });

  it("streams OpenAI-compatible text + chunked tool calls and native Anthropic Messages SSE", async () => {
    // 1. OpenAI-compatible
    setVaultCredentials({
      key: "sk-openai-test",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        makeChunkedStream([
          'data: {"choices":[{"delta":{"content":"Checking file..."}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"read_file","arguments":"{\\"path\\":"}}]}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"main.py\\"}"}}]}}]}\n\n',
          "data: [DONE]\n\n",
        ]),
        { status: 200 }
      )
    );

    const openaiEvents = [];
    for await (const ev of streamProviderCompletion({
      messages: [{ role: "user", content: "Inspect main.py" }],
      tools: getWorkspaceToolDefinitions(),
      vaultFetch: executeVaultFetch,
      metadata: getVaultMetadata()!,
    })) {
      openaiEvents.push(ev);
    }

    expect(openaiEvents).toContainEqual({
      type: "text-delta",
      text: "Checking file...",
    });
    expect(openaiEvents).toContainEqual({
      type: "tool-call",
      id: "call_1",
      name: "read_file",
      argsJson: '{"path":"main.py"}',
    });

    // 2. Native Anthropic
    setVaultCredentials({
      key: "sk-ant-test",
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-sonnet-4-20250514",
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        makeChunkedStream([
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi from Claude"}}\n\n',
          'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"run_code","input":{}}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{}"}}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n',
        ]),
        { status: 200 }
      )
    );

    const anthropicEvents = [];
    for await (const ev of streamProviderCompletion({
      messages: [{ role: "user", content: "Run code" }],
      tools: getWorkspaceToolDefinitions(),
      vaultFetch: executeVaultFetch,
      metadata: getVaultMetadata()!,
    })) {
      anthropicEvents.push(ev);
    }

    expect(anthropicEvents).toContainEqual({
      type: "text-delta",
      text: "Hi from Claude",
    });
    expect(anthropicEvents).toContainEqual({
      type: "tool-call",
      id: "toolu_1",
      name: "run_code",
      argsJson: "{}",
    });
  });

  it("exposes strictly 3 workspace tools, never leaks keys in prompt, and caps runaway tool loops", async () => {
    const tools = getWorkspaceToolDefinitions();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "edit_file",
      "read_file",
      "run_code",
    ]);

    const systemPrompt = buildAgentSystemPrompt("python", ["main.py"]);
    expect(systemPrompt).not.toMatch(/sk-/);

    setVaultCredentials({
      key: "sk-loop-secret",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });

    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    const ws = createWorkspaceDoc(ydoc);
    ws.seedTemplate("python");

    let fetchCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      fetchCount += 1;
      // Model keeps requesting read_file indefinitely
      return new Response(
        makeChunkedStream([
          `data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c_${fetchCount}","function":{"name":"read_file","arguments":"{\\"path\\":\\"main.py\\"}"}}]}}]}\n\n`,
          "data: [DONE]\n\n",
        ]),
        { status: 200 }
      );
    });

    const result = await runAgentTurn({
      ydoc,
      awareness,
      messageId: "turn-1",
      prompt: "Loop forever",
      maxToolIterations: 6,
      vaultFetch: executeVaultFetch,
      metadata: getVaultMetadata()!,
      runCodeExecutor: async () => ({
        id: "exec-1",
        timestamp: Date.now(),
        template: "python",
        stdout: "",
        stderr: "",
        exitCode: 0,
        durationMs: 5,
      }),
    });

    expect(fetchCount).toBeLessThanOrEqual(7);
    expect(result.status).toBe("complete");
    expect(result.toolTraces?.length).toBeLessThanOrEqual(6);
  });

  it("enforces single-tab relay claims, request budgets, and instant kill switch", async () => {
    const docRelay1 = new Y.Doc();
    const docRelay2 = new Y.Doc();
    const docGuest = new Y.Doc();

    const syncAll = () => {
      const u1 = Y.encodeStateAsUpdate(docRelay1);
      const u2 = Y.encodeStateAsUpdate(docRelay2);
      const ug = Y.encodeStateAsUpdate(docGuest);
      for (const d of [docRelay1, docRelay2, docGuest]) {
        Y.applyUpdate(d, u1);
        Y.applyUpdate(d, u2);
        Y.applyUpdate(d, ug);
      }
    };
    for (const d of [docRelay1, docRelay2, docGuest]) {
      d.on("update", syncAll);
    }

    const aw1 = new Awareness(docRelay1);
    const aw2 = new Awareness(docRelay2);
    const executedBy: number[] = [];

    const relay1 = new TabRelayController({
      ydoc: docRelay1,
      awareness: aw1,
      executeTurn: async () => {
        executedBy.push(1);
      },
    });
    const relay2 = new TabRelayController({
      ydoc: docRelay2,
      awareness: aw2,
      executeTurn: async () => {
        executedBy.push(2);
      },
    });

    relay1.enableRelay(1);
    relay2.enableRelay(1);
    expect(aw1.getLocalState()?.aiRelay).toMatchObject({
      relayEnabled: true,
      remainingRequests: 1,
    });

    const guestWs = createWorkspaceDoc(docGuest);
    const pendingMsg: AiMessageRecord = {
      id: "req-1",
      authorClientId: docGuest.clientID,
      role: "user",
      prompt: "Help debug",
      status: "pending",
      createdAt: Date.now(),
    };
    guestWs.enqueueAiPrompt(pendingMsg);

    await Promise.resolve();
    await Promise.resolve();

    // Deterministic single-tab claim: strictly one relay executed the request
    expect(executedBy).toHaveLength(1);

    // Budget exhausted: second prompt must NOT be claimed
    guestWs.enqueueAiPrompt({
      ...pendingMsg,
      id: "req-2",
    });
    await Promise.resolve();
    expect(executedBy).toHaveLength(1);

    // Kill switch aborts in-flight work immediately
    let observedAbort = false;
    const docAbort = new Y.Doc();
    const awAbort = new Awareness(docAbort);
    const abortRelay = new TabRelayController({
      ydoc: docAbort,
      awareness: awAbort,
      executeTurn: async (_msg, signal) => {
        await new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => {
            observedAbort = true;
            resolve();
          });
        });
      },
    });
    abortRelay.enableRelay(5);
    createWorkspaceDoc(docAbort).enqueueAiPrompt({
      ...pendingMsg,
      id: "req-abort",
    });
    abortRelay.revokeRelay();
    await Promise.resolve();

    expect(observedAbort).toBe(true);
    expect(abortRelay.isRelayEnabled()).toBe(false);
    expect(awAbort.getLocalState()?.aiRelay?.relayEnabled).toBe(false);

    relay1.destroy();
    relay2.destroy();
    abortRelay.destroy();
  });
});
