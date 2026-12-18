import { strToU8, zipSync } from "fflate";
import type * as Y from "yjs";
import type {
  AiMessageRecord,
  ExecutionLogEntry,
  PostgresResultTable,
} from "../../shared/contracts";
import { createWorkspaceDoc } from "../yjs/doc-store";

function formatPgTableMarkdown(table: PostgresResultTable): string {
  if (table.columns.length === 0) {
    return table.affectedRows !== undefined
      ? `_Affected rows: ${table.affectedRows}_`
      : "_No rows returned._";
  }

  const header = `| ${table.columns.join(" | ")} |`;
  const divider = `| ${table.columns.map(() => "---").join(" | ")} |`;
  const rows = table.rows.map(
    (row) =>
      `| ${row
        .map((cell) => (cell === null ? "NULL" : String(cell).replace(/\|/g, "\\|")))
        .join(" | ")} |`
  );

  return [header, divider, ...rows].join("\n");
}

function formatExecutionLogMarkdown(logs: ExecutionLogEntry[]): string {
  if (logs.length === 0) {
    return "_No code executions recorded._\n";
  }

  return logs
    .map((entry, idx) => {
      const parts: string[] = [
        `### Run ${idx + 1} (${entry.template}) — exit ${entry.exitCode} (${entry.durationMs}ms)${entry.timedOut ? " [TIMED OUT]" : ""}`,
      ];
      if (entry.stdout.trim().length > 0) {
        parts.push("**stdout:**\n```text\n" + entry.stdout.trimEnd() + "\n```");
      }
      if (entry.stderr.trim().length > 0) {
        parts.push("**stderr:**\n```text\n" + entry.stderr.trimEnd() + "\n```");
      }
      if (entry.pgTable) {
        parts.push("**Query Results:**\n" + formatPgTableMarkdown(entry.pgTable));
      }
      return parts.join("\n\n");
    })
    .join("\n\n---\n\n");
}

function formatAiTranscriptMarkdown(
  messages: AiMessageRecord[],
  ydoc: Y.Doc
): string {
  const ws = createWorkspaceDoc(ydoc);
  const edits = ws.getProposedEdits();
  const sections: string[] = [];

  if (messages.length === 0) {
    sections.push("_No AI messages recorded._");
  } else {
    for (const msg of messages) {
      const author =
        msg.role === "user"
          ? `**User** (${msg.authorName ?? `client-${msg.authorClientId}`})`
          : "**Assistant**";
      const body = msg.prompt ?? msg.content ?? "";
      const lines = [`### ${author} [${msg.status}]`, body];

      if (msg.toolTraces && msg.toolTraces.length > 0) {
        lines.push(
          "**Tools:**\n" +
            msg.toolTraces
              .map((t) => `- \`${t.name}\`: ${t.resultSummary}`)
              .join("\n")
        );
      }
      if (msg.errorMessage) {
        lines.push(`**Error:** ${msg.errorMessage}`);
      }
      sections.push(lines.join("\n\n"));
    }
  }

  if (edits.length > 0) {
    sections.push(
      "### Staged Diffs\n\n" +
        edits
          .map(
            (e) =>
              `- **${e.path}** (${e.status}): ${e.summary}`
          )
          .join("\n")
    );
  }

  return sections.join("\n\n");
}

export function buildMarkdownExport(ydoc: Y.Doc): string {
  const ws = createWorkspaceDoc(ydoc);
  const roomMeta = ws.getRoomMeta();
  const files = ws.listFiles();
  const logs = ws.getExecutionLogs();
  const messages = ws.getAiMessages();

  const parts: string[] = [
    "# WispRoom Interview Session Export",
    "",
    `- **Template:** ${roomMeta?.template ?? "unknown"}`,
    `- **Exported At:** ${new Date().toISOString()}`,
    "",
    "## Workspace Files",
    "",
  ];

  for (const file of files) {
    const content = ws.getFileText(file.id).toString();
    parts.push(
      `### \`${file.path}\``,
      "",
      `\`\`\`${file.language}`,
      content.replace(/\n$/, ""),
      "```",
      ""
    );
  }

  parts.push(
    "## Execution Output",
    "",
    formatExecutionLogMarkdown(logs),
    "",
    "## AI Transcript & Staged Diffs",
    "",
    formatAiTranscriptMarkdown(messages, ydoc),
    ""
  );

  return parts.join("\n");
}

export function buildZipExport(ydoc: Y.Doc): Uint8Array {
  const ws = createWorkspaceDoc(ydoc);
  const files = ws.listFiles();
  const logs = ws.getExecutionLogs();
  const messages = ws.getAiMessages();

  const archiveEntries: Record<string, Uint8Array> = {
    "README.md": strToU8(buildMarkdownExport(ydoc)),
    "execution-log.md": strToU8(
      `# Execution Output\n\n${formatExecutionLogMarkdown(logs)}\n`
    ),
    "ai-transcript.md": strToU8(
      `# AI Transcript & Staged Diffs\n\n${formatAiTranscriptMarkdown(messages, ydoc)}\n`
    ),
  };

  for (const file of files) {
    const cleanPath = file.path.replace(/^\/+/, "");
    const content = ws.getFileText(file.id).toString();
    archiveEntries[`workspace/${cleanPath}`] = strToU8(content);
  }

  return zipSync(archiveEntries);
}
