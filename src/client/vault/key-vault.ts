import {
  EndpointPinningError,
  VaultLockedError,
  type ProviderId,
  type VaultCredentialsInput,
  type VaultMetadata,
} from "../../shared/contracts";

let secretVault: VaultCredentialsInput | null = null;

const PINNED_PROVIDER_ORIGINS: Partial<Record<ProviderId, string>> = {
  openai: "https://api.openai.com",
  openrouter: "https://openrouter.ai",
  gemini: "https://generativelanguage.googleapis.com",
  anthropic: "https://api.anthropic.com",
};

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/(?:chat\/completions|messages|models)$/i, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new EndpointPinningError("Invalid BYOK base URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new EndpointPinningError("BYOK base URL must use http or https");
  }
  return trimmed;
}

export function setVaultCredentials(input: VaultCredentialsInput): void {
  const normalizedBaseUrl = normalizeBaseUrl(input.baseUrl);
  const expectedOrigin = PINNED_PROVIDER_ORIGINS[input.provider];
  if (expectedOrigin) {
    const actualOrigin = new URL(normalizedBaseUrl).origin;
    if (actualOrigin !== expectedOrigin) {
      throw new EndpointPinningError(
        `Provider "${input.provider}" base URL must use origin ${expectedOrigin}. Select Custom for custom endpoints.`
      );
    }
    if (input.key.trim().length === 0) {
      throw new VaultLockedError(`API key is required for ${input.provider}.`);
    }
  }

  const trimmedModel = input.model.trim();
  if (trimmedModel.length === 0) {
    throw new EndpointPinningError("Model ID is required");
  }

  secretVault = {
    key: input.key.trim(),
    provider: input.provider,
    baseUrl: normalizedBaseUrl,
    model: trimmedModel,
  };
}

export function clearVault(): void {
  if (secretVault) {
    secretVault.key = "";
  }
  secretVault = null;
}

export function hasVaultCredentials(): boolean {
  return secretVault !== null;
}

export function getVaultMetadata(): VaultMetadata | null {
  if (!secretVault) return null;
  return {
    provider: secretVault.provider,
    baseUrl: secretVault.baseUrl,
    model: secretVault.model,
  };
}

export async function executeVaultFetch(
  endpointSuffix: string,
  init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> }
): Promise<Response> {
  if (!secretVault) {
    throw new VaultLockedError();
  }

  if (
    typeof endpointSuffix !== "string" ||
    !endpointSuffix.startsWith("/") ||
    endpointSuffix.startsWith("//") ||
    endpointSuffix.includes("://") ||
    endpointSuffix.includes("\\")
  ) {
    throw new EndpointPinningError();
  }

  const segments = endpointSuffix.split("/");
  if (segments.some((seg) => seg === ".." || seg === ".")) {
    throw new EndpointPinningError();
  }

  const pinnedBase = new URL(secretVault.baseUrl);
  const pinnedBasePath = pinnedBase.pathname.replace(/\/+$/, "");
  const targetUrl = `${pinnedBase.origin}${pinnedBasePath}${endpointSuffix}`;
  const parsedTarget = new URL(targetUrl);

  if (
    parsedTarget.origin !== pinnedBase.origin ||
    !parsedTarget.pathname.startsWith(pinnedBasePath)
  ) {
    throw new EndpointPinningError();
  }

  const headers = new Headers(init.headers);
  if (secretVault.provider === "anthropic") {
    headers.delete("Authorization");
    headers.set("x-api-key", secretVault.key);
    headers.set("anthropic-version", "2023-06-01");
    headers.set("anthropic-dangerous-direct-browser-access", "true");
  } else {
    headers.delete("x-api-key");
    if (secretVault.key.length > 0) {
      headers.set("Authorization", `Bearer ${secretVault.key}`);
    }
  }

  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(targetUrl, {
    ...init,
    headers,
  });
}
