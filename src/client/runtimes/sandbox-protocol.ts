import {
  PathTraversalError,
  type SandboxInboundMessage,
} from "../../shared/contracts";

const ALLOWED_TYPES = new Set<SandboxInboundMessage["type"]>([
  "ready",
  "stdout",
  "stderr",
  "result",
  "error",
]);

export function validateSandboxMessage(
  event: { origin: string; source: unknown; data: unknown },
  expectedSource: unknown
): SandboxInboundMessage | null {
  if (event.origin !== "null") {
    return null;
  }
  if (expectedSource == null || event.source !== expectedSource) {
    return null;
  }
  if (typeof event.data !== "object" || event.data === null) {
    return null;
  }

  const raw = event.data as Record<string, unknown>;
  if (
    typeof raw.type !== "string" ||
    !ALLOWED_TYPES.has(raw.type as SandboxInboundMessage["type"])
  ) {
    return null;
  }
  if (typeof raw.runId !== "string" || raw.runId.length === 0) {
    return null;
  }
  if (raw.payload !== undefined && typeof raw.payload !== "string") {
    return null;
  }
  if (
    raw.durationMs !== undefined &&
    (typeof raw.durationMs !== "number" || !Number.isFinite(raw.durationMs))
  ) {
    return null;
  }

  return {
    type: raw.type as SandboxInboundMessage["type"],
    runId: raw.runId,
    ...(raw.payload !== undefined ? { payload: raw.payload } : {}),
    ...(raw.durationMs !== undefined ? { durationMs: raw.durationMs } : {}),
  };
}

export function normalizeVirtualPath(rawPath: string): string {
  if (typeof rawPath !== "string" || rawPath.trim().length === 0) {
    throw new PathTraversalError("Virtual path must be a non-empty string");
  }
  if (rawPath.includes("\0")) {
    throw new PathTraversalError("Virtual path contains null byte");
  }
  if (rawPath.includes("\\")) {
    throw new PathTraversalError("Backslashes are forbidden in virtual paths");
  }
  if (/^[A-Za-z]:/.test(rawPath)) {
    throw new PathTraversalError("Windows drive paths are forbidden");
  }
  if (rawPath.startsWith("/")) {
    throw new PathTraversalError("Absolute paths are forbidden in virtual FS");
  }

  const parts = rawPath.split("/");
  const normalized: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part === "..") {
      throw new PathTraversalError("Parent directory traversal (..) is forbidden");
    }
    normalized.push(part);
  }

  if (normalized.length === 0) {
    throw new PathTraversalError("Virtual path resolved to empty");
  }

  return normalized.join("/");
}
