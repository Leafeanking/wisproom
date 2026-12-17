import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  NotImplementedError,
  type AiMessageRecord,
  type ExecutionLogEntry,
  type RuntimeTemplate,
  type VaultMetadata,
} from "../../shared/contracts";
import type { executeVaultFetch } from "../vault/key-vault";

export const WORKSPACE_TOOLS = ["read_file", "run_code", "edit_file"] as const;

export interface WorkspaceToolDefinition {
  name: "read_file" | "run_code" | "edit_file";
  description: string;
  parameters: Record<string, unknown>;
}

export function getWorkspaceToolDefinitions(): WorkspaceToolDefinition[] {
  throw new NotImplementedError("getWorkspaceToolDefinitions");
}

export function buildAgentSystemPrompt(
  _template: RuntimeTemplate,
  _filePaths: string[]
): string {
  throw new NotImplementedError("buildAgentSystemPrompt");
}

export async function runAgentTurn(_params: {
  ydoc: Y.Doc;
  awareness: Awareness;
  messageId: string;
  prompt: string;
  maxToolIterations?: number;
  signal?: AbortSignal;
  vaultFetch: typeof executeVaultFetch;
  metadata: VaultMetadata;
  runCodeExecutor: (
    draftOverrides?: Record<string, string>
  ) => Promise<ExecutionLogEntry>;
}): Promise<AiMessageRecord> {
  throw new NotImplementedError("runAgentTurn");
}
