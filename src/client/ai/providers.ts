import {
  NotImplementedError,
  type VaultMetadata,
} from "../../shared/contracts";
import type { executeVaultFetch } from "../vault/key-vault";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: Array<{ id: string; name: string; argsJson: string }>;
}

export type StreamDeltaEvent =
  | { type: "text-delta"; text: string }
  | { type: "tool-call"; id: string; name: string; argsJson: string }
  | { type: "done" };

export async function* streamProviderCompletion(_params: {
  messages: ChatMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
  vaultFetch: typeof executeVaultFetch;
  metadata: VaultMetadata;
}): AsyncGenerator<StreamDeltaEvent, void, unknown> {
  throw new NotImplementedError("streamProviderCompletion");
}
