import { EndpointPinningError, type ProviderId } from "../../shared/contracts";
import type { executeVaultFetch } from "../vault/key-vault";

interface OpenAiModelsResponse {
  data?: Array<{ id?: unknown }>;
  models?: Array<{ id?: unknown; name?: unknown }>;
}

function normalizeValidatedBaseUrl(rawUrl: string): {
  baseUrl: string;
  origin: string;
} {
  const trimmedBase = rawUrl
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/(?:chat\/completions|messages|models)$/i, "");
  let parsedBase: URL;
  try {
    parsedBase = new URL(trimmedBase);
  } catch {
    throw new EndpointPinningError("Invalid base URL");
  }

  if (parsedBase.protocol !== "https:" && parsedBase.protocol !== "http:") {
    throw new EndpointPinningError("Base URL must use http or https");
  }

  return {
    baseUrl: trimmedBase,
    origin: parsedBase.origin,
  };
}

function buildProviderHeaders(
  provider: ProviderId,
  apiKey: string
): Headers {
  const headers = new Headers();
  if (provider === "anthropic") {
    headers.set("x-api-key", apiKey);
    headers.set("anthropic-version", "2023-06-01");
    headers.set("anthropic-dangerous-direct-browser-access", "true");
  } else if (apiKey.trim().length > 0) {
    headers.set("Authorization", `Bearer ${apiKey.trim()}`);
  }
  return headers;
}

function wrapNetworkError(err: unknown, targetUrl: string): Error {
  if (err instanceof TypeError) {
    return new Error(
      `Network/CORS error reaching ${targetUrl}. Check that the URL is reachable and allows browser CORS.`
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

export async function fetchAvailableModels(params: {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  signal?: AbortSignal;
}): Promise<string[]> {
  const { baseUrl, origin } = normalizeValidatedBaseUrl(params.baseUrl);
  const targetUrl = `${baseUrl}/models`;
  if (new URL(targetUrl).origin !== origin) {
    throw new EndpointPinningError("Model discovery URL origin mismatch");
  }

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: "GET",
      headers: buildProviderHeaders(params.provider, params.apiKey),
      signal: params.signal,
    });
  } catch (err) {
    throw wrapNetworkError(err, targetUrl);
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching models`);
  }

  const json = (await response.json()) as OpenAiModelsResponse;
  const ids = new Set<string>();

  if (Array.isArray(json.data)) {
    for (const item of json.data) {
      if (typeof item?.id === "string" && item.id.trim().length > 0) {
        ids.add(item.id.trim());
      }
    }
  }

  if (Array.isArray(json.models)) {
    for (const item of json.models) {
      const candidate =
        typeof item?.id === "string"
          ? item.id
          : typeof item?.name === "string"
            ? item.name.replace(/^models\//, "")
            : "";
      if (candidate.trim().length > 0) {
        ids.add(candidate.trim());
      }
    }
  }

  return Array.from(ids).sort((a, b) => a.localeCompare(b));
}

export async function testProviderConnectivity(params: {
  provider: ProviderId;
  baseUrl: string;
  model: string;
  apiKey?: string;
  useVaultFetch?: typeof executeVaultFetch;
  signal?: AbortSignal;
}): Promise<{ reply: string; latencyMs: number }> {
  const { baseUrl, origin } = normalizeValidatedBaseUrl(params.baseUrl);
  const trimmedModel = params.model.trim();
  if (trimmedModel.length === 0) {
    throw new Error("Model ID is required");
  }

  const isAnthropic = params.provider === "anthropic";
  const suffix = isAnthropic ? "/messages" : "/chat/completions";
  const targetUrl = `${baseUrl}${suffix}`;
  const body = JSON.stringify({
    model: trimmedModel,
    max_tokens: 32,
    stream: false,
    messages: [{ role: "user", content: "hello" }],
  });

  const startedAt = performance.now();
  let response: Response;

  try {
    if (params.useVaultFetch) {
      response = await params.useVaultFetch(suffix, {
        method: "POST",
        body,
        signal: params.signal,
      });
    } else {
      if (new URL(targetUrl).origin !== origin) {
        throw new EndpointPinningError("Connectivity test URL origin mismatch");
      }
      const headers = buildProviderHeaders(params.provider, params.apiKey ?? "");
      headers.set("Content-Type", "application/json");
      response = await fetch(targetUrl, {
        method: "POST",
        headers,
        body,
        signal: params.signal,
      });
    }
  } catch (err) {
    throw wrapNetworkError(err, targetUrl);
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as {
        error?: { message?: unknown };
        message?: unknown;
      };
      const msg =
        typeof errJson?.error?.message === "string"
          ? errJson.error.message
          : typeof errJson?.message === "string"
            ? errJson.message
            : "";
      if (msg.trim().length > 0) {
        detail = `${detail}: ${msg.trim().slice(0, 140)}`;
      }
    } catch {
      // Non-JSON error response
    }
    throw new Error(detail);
  }

  const data = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: unknown;
        reasoning_content?: unknown;
        reasoning?: unknown;
      };
    }>;
    content?: Array<{ type?: unknown; text?: unknown; thinking?: unknown }>;
  };

  let reply = "";
  if (isAnthropic && Array.isArray(data.content)) {
    reply = data.content
      .filter((b) => typeof b?.text === "string")
      .map((b) => b.text as string)
      .join("")
      .trim();
    if (reply.length === 0) {
      const thinking = data.content
        .filter((b) => typeof b?.thinking === "string")
        .map((b) => b.thinking as string)
        .join("")
        .trim();
      if (thinking.length > 0) {
        reply = `[Reasoning verified] ${thinking.slice(0, 120)}`;
      }
    }
  } else if (Array.isArray(data.choices)) {
    const msg = data.choices[0]?.message;
    const raw = msg?.content;
    if (typeof raw === "string" && raw.trim().length > 0) {
      reply = raw.trim();
    } else {
      const reasoningRaw =
        typeof msg?.reasoning_content === "string"
          ? msg.reasoning_content
          : typeof msg?.reasoning === "string"
            ? msg.reasoning
            : "";
      if (reasoningRaw.trim().length > 0) {
        reply = `[Reasoning verified] ${reasoningRaw.trim().slice(0, 120)}`;
      }
    }
  }

  return {
    reply: reply.length > 0 ? reply.slice(0, 160) : "(Connected, empty reply)",
    latencyMs,
  };
}
