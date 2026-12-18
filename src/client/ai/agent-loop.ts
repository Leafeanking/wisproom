import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  AI_STREAM_THROTTLE_MS,
  DEFAULT_MAX_TOOL_ITERATIONS,
  type AiMessageRecord,
  type ExecutionLogEntry,
  type RuntimeTemplate,
  type ToolCallTrace,
  type VaultMetadata,
} from "../../shared/contracts";
import type { executeVaultFetch } from "../vault/key-vault";
import {
  createWorkspaceDoc,
  ThrottledStreamBroadcaster,
} from "../yjs/doc-store";
import { stageProposedEdit } from "../yjs/staged-diff";
import { streamProviderCompletion, type ChatMessage } from "./providers";

export const WORKSPACE_TOOLS = ["read_file", "run_code", "edit_file"] as const;

export interface WorkspaceToolDefinition {
  name: "read_file" | "run_code" | "edit_file";
  description: string;
  parameters: Record<string, unknown>;
}

export function getWorkspaceToolDefinitions(): WorkspaceToolDefinition[] {
  return [
    {
      name: "read_file",
      description:
        "Read the current UTF-8 source text of a file in the collaborative workspace.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative workspace file path (e.g. main.py or src/index.ts).",
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "run_code",
      description:
        "Execute the active runtime workspace (optionally with in-memory file draft overrides) and return stdout, stderr, exit code, or SQL query table.",
      parameters: {
        type: "object",
        properties: {
          draftOverrides: {
            type: "object",
            description:
              "Optional map of relative file paths to temporary content overrides for this run only.",
            additionalProperties: { type: "string" },
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: "edit_file",
      description:
        "Stage a proposed edit to an existing workspace file for human review. Never mutates the file directly until accepted.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative path of the file to propose editing.",
          },
          updatedContent: {
            type: "string",
            description: "Full proposed replacement content for the file.",
          },
          summary: {
            type: "string",
            description: "Short human-readable summary of the proposed change.",
          },
        },
        required: ["path", "updatedContent", "summary"],
        additionalProperties: false,
      },
    },
  ];
}

export function buildAgentSystemPrompt(
  template: RuntimeTemplate,
  filePaths: string[],
  context?: {
    activeFilePath?: string | null;
    entrypointPath?: string | null;
  }
): string {
  const listedFiles =
    filePaths.length > 0 ? filePaths.map((p) => `- ${p}`).join("\n") : "- (empty)";

  const contextLines: string[] = [];
  if (context?.activeFilePath) {
    contextLines.push(`Active editor file: ${context.activeFilePath}`);
  }
  if (context?.entrypointPath) {
    contextLines.push(`Execution entrypoint: ${context.entrypointPath}`);
  }

  return [
    "You are an AI pair-programming assistant inside a collaborative technical interview IDE.",
    `Active runtime template: ${template}.`,
    ...contextLines,
    "Current workspace files:",
    listedFiles,
    "",
    "Available tools:",
    "- read_file(path): Read the current file content.",
    "- run_code(draftOverrides?): Execute the workspace and inspect stdout/stderr/SQL output.",
    "- edit_file(path, updatedContent, summary): Stage a diff for human review (never overwrites files directly).",
    "",
    "Keep explanations concise, accurate, and grounded in observed file contents and execution output.",
  ].join("\n");
}

function summarizeRunResult(entry: ExecutionLogEntry): string {
  const parts = [`exit=${entry.exitCode}`, `duration=${entry.durationMs}ms`];
  if (entry.timedOut) parts.push("timedOut=true");
  if (entry.stdout.trim()) parts.push(`stdout=${entry.stdout.trim().slice(0, 1200)}`);
  if (entry.stderr.trim()) parts.push(`stderr=${entry.stderr.trim().slice(0, 1200)}`);
  if (entry.pgTable) {
    parts.push(
      `sql=${JSON.stringify({
        columns: entry.pgTable.columns,
        rows: entry.pgTable.rows.slice(0, 25),
      })}`
    );
  }
  return parts.join(" | ");
}

export async function runAgentTurn(params: {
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
  activeFilePath?: string | null;
  entrypointPath?: string | null;
  excludeUserMessageId?: string;
}): Promise<AiMessageRecord> {
  const ws = createWorkspaceDoc(params.ydoc);
  const roomMeta = ws.getRoomMeta();
  const template: RuntimeTemplate = roomMeta?.template ?? "python";
  const filePaths = ws.listFiles().map((f) => f.path);
  const tools = getWorkspaceToolDefinitions();
  const maxIterations = params.maxToolIterations ?? DEFAULT_MAX_TOOL_ITERATIONS;

  const historyMessages: ChatMessage[] = [];
  const committedHistory = ws
    .getAiMessages()
    .filter(
      (m) =>
        m.status === "complete" &&
        m.id !== params.messageId &&
        m.id !== params.excludeUserMessageId
    )
    .slice(-20);

  for (const hist of committedHistory) {
    if (hist.role === "user" && hist.prompt && hist.prompt.trim().length > 0) {
      historyMessages.push({ role: "user", content: hist.prompt });
    } else if (
      hist.role === "assistant" &&
      hist.content &&
      hist.content.trim().length > 0
    ) {
      historyMessages.push({ role: "assistant", content: hist.content });
    }
  }

  const conversation: ChatMessage[] = [
    {
      role: "system",
      content: buildAgentSystemPrompt(template, filePaths, {
        activeFilePath: params.activeFilePath,
        entrypointPath: params.entrypointPath,
      }),
    },
    ...historyMessages,
    {
      role: "user",
      content: params.prompt,
    },
  ];

  const broadcaster = new ThrottledStreamBroadcaster(
    params.awareness,
    AI_STREAM_THROTTLE_MS
  );
  const toolTraces: ToolCallTrace[] = [];
  const proposedEditIds: string[] = [];
  const stagedSignatures = new Set<string>();
  const createdAt = Date.now();
  let finalText = "";
  let duplicateEditDetected = false;

  try {
    broadcaster.pushChunk(params.messageId, "", null, true);
    for (let iter = 0; iter <= maxIterations; iter += 1) {
      if (params.signal?.aborted) {
        const abortedRecord: AiMessageRecord = {
          id: params.messageId,
          authorClientId: params.ydoc.clientID,
          role: "assistant",
          content: finalText || "Request aborted.",
          status: "aborted",
          toolTraces,
          proposedEditIds,
          createdAt,
          completedAt: Date.now(),
        };
        broadcaster.complete(params.ydoc, abortedRecord);
        return abortedRecord;
      }

      let roundText = "";
      const roundToolCalls: Array<{ id: string; name: string; argsJson: string }> =
        [];

      for await (const ev of streamProviderCompletion({
        messages: conversation,
        tools: iter < maxIterations ? tools : undefined,
        signal: params.signal,
        vaultFetch: params.vaultFetch,
        metadata: params.metadata,
      })) {
        if (ev.type === "reasoning-delta") {
          if (finalText.length === 0) {
            broadcaster.pushChunk(params.messageId, "", null, true);
          }
        } else if (ev.type === "text-delta") {
          roundText += ev.text;
          finalText += ev.text;
          broadcaster.pushChunk(params.messageId, finalText, null, false);
        } else if (ev.type === "tool-call") {
          roundToolCalls.push({
            id: ev.id,
            name: ev.name,
            argsJson: ev.argsJson,
          });
        }
      }

      if (roundToolCalls.length === 0 || iter >= maxIterations) {
        break;
      }

      conversation.push({
        role: "assistant",
        content: roundText,
        toolCalls: roundToolCalls,
      });

      for (const tc of roundToolCalls) {
        if (toolTraces.length >= maxIterations) {
          break;
        }

        broadcaster.pushChunk(params.messageId, finalText, tc.name);

        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.argsJson || "{}") as Record<
            string,
            unknown
          >;
        } catch {
          parsedArgs = {};
        }

        let toolResultText = "";
        let traceSummary = "";

        if (tc.name === "read_file") {
          const requestedPath =
            typeof parsedArgs.path === "string" ? parsedArgs.path : "";
          const fileMeta = ws.getFileByPath(requestedPath);
          if (!fileMeta) {
            toolResultText = `File not found: ${requestedPath}`;
            traceSummary = `Not found (${requestedPath})`;
          } else {
            const content = ws.getFileText(fileMeta.id).toString();
            toolResultText = content;
            traceSummary = `Read ${requestedPath} (${content.length} chars)`;
          }
          toolTraces.push({
            id: tc.id,
            name: "read_file",
            args: parsedArgs,
            resultSummary: traceSummary,
          });
        } else if (tc.name === "run_code") {
          const overrides =
            typeof parsedArgs.draftOverrides === "object" &&
            parsedArgs.draftOverrides !== null
              ? (parsedArgs.draftOverrides as Record<string, string>)
              : undefined;
          const runResult = await params.runCodeExecutor(overrides);
          toolResultText = summarizeRunResult(runResult);
          traceSummary = `Exit ${runResult.exitCode} (${runResult.durationMs}ms)`;
          toolTraces.push({
            id: tc.id,
            name: "run_code",
            args: parsedArgs,
            resultSummary: traceSummary,
          });
        } else if (tc.name === "edit_file") {
          const requestedPath =
            typeof parsedArgs.path === "string" ? parsedArgs.path : "";
          const updatedContent =
            typeof parsedArgs.updatedContent === "string"
              ? parsedArgs.updatedContent
              : "";
          const summary =
            typeof parsedArgs.summary === "string"
              ? parsedArgs.summary
              : "Proposed AI edit";

          const fileMeta = ws.getFileByPath(requestedPath);
          if (!fileMeta) {
            toolResultText = `Cannot stage edit: file not found (${requestedPath})`;
            traceSummary = `Not found (${requestedPath})`;
          } else {
            const sig = `${fileMeta.id}::${updatedContent}`;
            if (stagedSignatures.has(sig)) {
              duplicateEditDetected = true;
              break;
            }
            stagedSignatures.add(sig);
            const staged = stageProposedEdit(params.ydoc, {
              fileId: fileMeta.id,
              proposedContent: updatedContent,
              summary,
              authorMessageId: params.messageId,
            });
            proposedEditIds.push(staged.editId);
            toolResultText = `Staged proposed edit ${staged.editId} for ${requestedPath}: ${summary}`;
            traceSummary = `Staged diff on ${requestedPath}: ${summary}`;
          }
          toolTraces.push({
            id: tc.id,
            name: "edit_file",
            args: parsedArgs,
            resultSummary: traceSummary,
          });
        } else {
          toolResultText = `Unknown tool: ${tc.name}`;
        }

        conversation.push({
          role: "tool",
          toolCallId: tc.id,
          content: toolResultText,
        });
      }

      if (duplicateEditDetected || toolTraces.length >= maxIterations) {
        break;
      }
    }

    const completedContent =
      finalText.trim().length > 0
        ? finalText.trim()
        : proposedEditIds.length > 0
          ? `Staged ${proposedEditIds.length} proposed edit(s) for review.`
          : toolTraces.length > 0
            ? "Reached maximum tool iteration limit."
            : "";

    const completeRecord: AiMessageRecord = {
      id: params.messageId,
      authorClientId: params.ydoc.clientID,
      role: "assistant",
      content: completedContent,
      status: "complete",
      toolTraces,
      proposedEditIds,
      createdAt,
      completedAt: Date.now(),
    };
    broadcaster.complete(params.ydoc, completeRecord);
    return completeRecord;
  } catch (err) {
    const isAborted =
      params.signal?.aborted ||
      (err instanceof Error && err.name === "AbortError");
    const errMsg = err instanceof Error ? err.message : String(err);
    const errorRecord: AiMessageRecord = {
      id: params.messageId,
      authorClientId: params.ydoc.clientID,
      role: "assistant",
      content: finalText.trim(),
      status: isAborted ? "aborted" : "error",
      toolTraces,
      proposedEditIds,
      ...(isAborted ? {} : { errorMessage: errMsg }),
      createdAt,
      completedAt: Date.now(),
    };
    broadcaster.complete(params.ydoc, errorRecord);
    return errorRecord;
  }
}
