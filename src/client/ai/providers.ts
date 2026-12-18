import type { VaultMetadata } from "../../shared/contracts";
import type { executeVaultFetch } from "../vault/key-vault";
import { parseSseStream } from "./sse-parser";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: Array<{ id: string; name: string; argsJson: string }>;
}

export type StreamDeltaEvent =
  | { type: "text-delta"; text: string }
  | { type: "reasoning-delta"; text: string }
  | { type: "tool-call"; id: string; name: string; argsJson: string }
  | { type: "done" };

function wrapStreamFetchError(err: unknown, baseUrl: string): Error {
  if (
    err instanceof Error &&
    (err.name === "AbortError" || /aborted/i.test(err.message))
  ) {
    return err;
  }
  if (err instanceof TypeError) {
    return new Error(
      `Network or CORS error reaching ${baseUrl}. Direct browser requests to some cloud endpoints (e.g. OpenAI) may be blocked by CORS unless using a CORS-enabled provider (OpenRouter, Gemini, Anthropic, or a CORS-enabled local server).`
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

interface ToolShape {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

function isToolShape(value: unknown): value is ToolShape {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    "parameters" in value
  );
}

function toOpenAiTools(tools?: unknown[]): unknown[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((tool) => {
    if (isToolShape(tool)) {
      return {
        type: "function",
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      };
    }
    return tool;
  });
}

function toAnthropicTools(tools?: unknown[]): unknown[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((tool) => {
    if (isToolShape(tool)) {
      return {
        name: tool.name,
        description: tool.description,
        input_schema: tool.parameters,
      };
    }
    return tool;
  });
}

function toOpenAiMessages(messages: ChatMessage[]): unknown[] {
  return messages.map((msg) => {
    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      return {
        role: "assistant",
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: {
            name: tc.name,
            arguments: tc.argsJson,
          },
        })),
      };
    }
    if (msg.role === "tool") {
      return {
        role: "tool",
        tool_call_id: msg.toolCallId ?? "",
        content: msg.content,
      };
    }
    return {
      role: msg.role,
      content: msg.content,
    };
  });
}

function toAnthropicMessages(messages: ChatMessage[]): {
  system?: string;
  messages: unknown[];
} {
  const systemParts: string[] = [];
  const converted: unknown[] = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      systemParts.push(msg.content);
      continue;
    }

    if (msg.role === "assistant") {
      const blocks: unknown[] = [];
      if (msg.content.length > 0) {
        blocks.push({ type: "text", text: msg.content });
      }
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          let parsedInput: Record<string, unknown> = {};
          try {
            parsedInput = JSON.parse(tc.argsJson || "{}") as Record<
              string,
              unknown
            >;
          } catch {
            parsedInput = {};
          }
          blocks.push({
            type: "tool_use",
            id: tc.id,
            name: tc.name,
            input: parsedInput,
          });
        }
      }
      converted.push({
        role: "assistant",
        content: blocks.length > 0 ? blocks : [{ type: "text", text: "" }],
      });
      continue;
    }

    if (msg.role === "tool") {
      converted.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: msg.toolCallId ?? "",
            content: msg.content,
          },
        ],
      });
      continue;
    }

    converted.push({
      role: "user",
      content: msg.content,
    });
  }

  return {
    ...(systemParts.length > 0 ? { system: systemParts.join("\n\n") } : {}),
    messages: converted,
  };
}

async function* streamAnthropic(params: {
  messages: ChatMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
  vaultFetch: typeof executeVaultFetch;
  metadata: VaultMetadata;
}): AsyncGenerator<StreamDeltaEvent, void, unknown> {
  const { system, messages } = toAnthropicMessages(params.messages);
  const anthropicTools = toAnthropicTools(params.tools);

  let response: Response;
  try {
    response = await params.vaultFetch("/messages", {
      method: "POST",
      signal: params.signal,
      body: JSON.stringify({
        model: params.metadata.model,
        max_tokens: 4096,
        stream: true,
        ...(system ? { system } : {}),
        messages,
        ...(anthropicTools ? { tools: anthropicTools } : {}),
      }),
    });
  } catch (err) {
    throw wrapStreamFetchError(err, params.metadata.baseUrl);
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Anthropic request failed (${response.status}): ${errText.slice(0, 300)}`
    );
  }

  const toolBlocks = new Map<
    number,
    { id: string; name: string; argsJson: string; flushed: boolean }
  >();

  const flushBlock = (index: number): StreamDeltaEvent | null => {
    const block = toolBlocks.get(index);
    if (!block || block.flushed) return null;
    block.flushed = true;
    return {
      type: "tool-call",
      id: block.id,
      name: block.name,
      argsJson: block.argsJson.length > 0 ? block.argsJson : "{}",
    };
  };

  for await (const ev of parseSseStream(response.body, params.signal)) {
    if (ev.data === "[DONE]") {
      break;
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(ev.data) as Record<string, unknown>;
    } catch {
      continue;
    }

    const eventType =
      typeof payload.type === "string" ? payload.type : ev.event ?? "";

    if (eventType === "content_block_start") {
      const index = typeof payload.index === "number" ? payload.index : 0;
      const contentBlock = payload.content_block as
        | { type?: string; id?: string; name?: string }
        | undefined;
      if (contentBlock?.type === "tool_use") {
        toolBlocks.set(index, {
          id: contentBlock.id ?? `tool_${index}`,
          name: contentBlock.name ?? "",
          argsJson: "",
          flushed: false,
        });
      }
    } else if (eventType === "content_block_delta") {
      const index = typeof payload.index === "number" ? payload.index : 0;
      const delta = payload.delta as
        | {
            type?: string;
            text?: string;
            thinking?: string;
            partial_json?: string;
          }
        | undefined;
      if (delta?.type === "text_delta" && typeof delta.text === "string") {
        yield { type: "text-delta", text: delta.text };
      } else if (
        delta?.type === "thinking_delta" &&
        typeof delta.thinking === "string" &&
        delta.thinking.length > 0
      ) {
        yield { type: "reasoning-delta", text: delta.thinking };
      } else if (
        delta?.type === "input_json_delta" &&
        typeof delta.partial_json === "string"
      ) {
        const block = toolBlocks.get(index);
        if (block) {
          block.argsJson += delta.partial_json;
        }
      }
    } else if (eventType === "content_block_stop") {
      const index = typeof payload.index === "number" ? payload.index : 0;
      const flushed = flushBlock(index);
      if (flushed) yield flushed;
    } else if (eventType === "message_stop") {
      for (const index of Array.from(toolBlocks.keys()).sort((a, b) => a - b)) {
        const flushed = flushBlock(index);
        if (flushed) yield flushed;
      }
      break;
    }
  }

  for (const index of Array.from(toolBlocks.keys()).sort((a, b) => a - b)) {
    const flushed = flushBlock(index);
    if (flushed) yield flushed;
  }

  yield { type: "done" };
}

async function* streamOpenAiCompatible(params: {
  messages: ChatMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
  vaultFetch: typeof executeVaultFetch;
  metadata: VaultMetadata;
}): AsyncGenerator<StreamDeltaEvent, void, unknown> {
  const openAiTools = toOpenAiTools(params.tools);

  let response: Response;
  try {
    response = await params.vaultFetch("/chat/completions", {
      method: "POST",
      signal: params.signal,
      body: JSON.stringify({
        model: params.metadata.model,
        stream: true,
        messages: toOpenAiMessages(params.messages),
        ...(openAiTools ? { tools: openAiTools } : {}),
      }),
    });
  } catch (err) {
    throw wrapStreamFetchError(err, params.metadata.baseUrl);
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `LLM request failed (${response.status}): ${errText.slice(0, 300)}`
    );
  }

  const toolCallsByIndex = new Map<
    number,
    { id: string; name: string; argsJson: string }
  >();

  for await (const ev of parseSseStream(response.body, params.signal)) {
    if (ev.data === "[DONE]") {
      break;
    }

    let chunk: {
      choices?: Array<{
        delta?: {
          content?: string | null;
          reasoning_content?: string | null;
          reasoning?: string | null;
          tool_calls?: Array<{
            index?: number;
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
    };

    try {
      chunk = JSON.parse(ev.data) as typeof chunk;
    } catch {
      continue;
    }

    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (typeof delta.content === "string" && delta.content.length > 0) {
      yield { type: "text-delta", text: delta.content };
    } else if (
      typeof delta.reasoning_content === "string" &&
      delta.reasoning_content.length > 0
    ) {
      yield { type: "reasoning-delta", text: delta.reasoning_content };
    } else if (
      typeof delta.reasoning === "string" &&
      delta.reasoning.length > 0
    ) {
      yield { type: "reasoning-delta", text: delta.reasoning };
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const index = typeof tc.index === "number" ? tc.index : 0;
        const existing = toolCallsByIndex.get(index) ?? {
          id: tc.id ?? `call_${index}`,
          name: tc.function?.name ?? "",
          argsJson: "",
        };
        if (tc.id) existing.id = tc.id;
        if (tc.function?.name) existing.name = tc.function.name;
        if (typeof tc.function?.arguments === "string") {
          existing.argsJson += tc.function.arguments;
        }
        toolCallsByIndex.set(index, existing);
      }
    }
  }

  for (const index of Array.from(toolCallsByIndex.keys()).sort((a, b) => a - b)) {
    const tc = toolCallsByIndex.get(index)!;
    yield {
      type: "tool-call",
      id: tc.id,
      name: tc.name,
      argsJson: tc.argsJson.length > 0 ? tc.argsJson : "{}",
    };
  }

  yield { type: "done" };
}

export async function* streamProviderCompletion(params: {
  messages: ChatMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
  vaultFetch: typeof executeVaultFetch;
  metadata: VaultMetadata;
}): AsyncGenerator<StreamDeltaEvent, void, unknown> {
  if (params.metadata.provider === "anthropic") {
    yield* streamAnthropic(params);
  } else {
    yield* streamOpenAiCompatible(params);
  }
}
