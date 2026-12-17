import {
  NotImplementedError,
  type SandboxInboundMessage,
} from "../../shared/contracts";

export function validateSandboxMessage(
  _event: { origin: string; source: unknown; data: unknown },
  _expectedSource: unknown
): SandboxInboundMessage | null {
  throw new NotImplementedError("validateSandboxMessage");
}

export function normalizeVirtualPath(_rawPath: string): string {
  throw new NotImplementedError("normalizeVirtualPath");
}
