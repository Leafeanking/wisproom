import * as Y from "yjs";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { createWorkspaceDoc } from "../../../src/client/yjs/doc-store";
import { stageProposedEdit } from "../../../src/client/yjs/staged-diff";
import {
  buildMarkdownExport,
  buildZipExport,
} from "../../../src/client/export/exporter";

describe("1-Click Client Export (Markdown & ZIP)", () => {
  it("compiles workspace files, PostgreSQL result tables, and AI transcript into Markdown and ZIP without secrets", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    ws.setRoomMeta({
      template: "postgres",
      entrypointFileId: "placeholder",
      createdAt: 1_700_000_000_000,
    });

    const fSchema = ws.createFile(
      "schema.sql",
      "sql",
      "CREATE TABLE users (id INT, name TEXT);\n"
    );
    const fQuery = ws.createFile(
      "db/query.sql",
      "sql",
      "SELECT id, name FROM users;\n"
    );
    ws.setRoomMeta({
      template: "postgres",
      entrypointFileId: fQuery.id,
      createdAt: 1_700_000_000_000,
    });

    ws.appendExecutionLog({
      id: "run-1",
      timestamp: 1_700_000_001_000,
      template: "postgres",
      stdout: "",
      stderr: "",
      exitCode: 0,
      durationMs: 4,
      pgTable: {
        columns: ["id", "name"],
        rows: [
          [1, "Ada"],
          [2, "Grace"],
        ],
      },
    });

    ws.enqueueAiPrompt({
      id: "ai-1",
      authorClientId: 42,
      role: "user",
      prompt: "Optimize this query",
      status: "complete",
      createdAt: 1_700_000_002_000,
    });
    ws.enqueueAiPrompt({
      id: "ai-2",
      authorClientId: 42,
      role: "assistant",
      content: "Consider adding an index on `users(id)`.",
      status: "complete",
      createdAt: 1_700_000_003_000,
    });
    stageProposedEdit(ydoc, {
      fileId: fSchema.id,
      proposedContent:
        "CREATE TABLE users (id INT PRIMARY KEY, name TEXT);\n",
      summary: "Add primary key",
    });

    const markdown = buildMarkdownExport(ydoc);
    expect(markdown).toContain("schema.sql");
    expect(markdown).toContain("db/query.sql");
    expect(markdown).toContain("CREATE TABLE users");
    expect(markdown).toContain("| id | name |");
    expect(markdown).toContain("| 1 | Ada |");
    expect(markdown).toContain("Optimize this query");
    expect(markdown).toContain("Add primary key");

    const zipBytes = buildZipExport(ydoc);
    const unzipped = unzipSync(zipBytes);
    expect(strFromU8(unzipped["workspace/schema.sql"])).toBe(
      "CREATE TABLE users (id INT, name TEXT);\n"
    );
    expect(strFromU8(unzipped["workspace/db/query.sql"])).toBe(
      "SELECT id, name FROM users;\n"
    );
    expect(strFromU8(unzipped["execution-log.md"])).toContain("| 2 | Grace |");
    expect(strFromU8(unzipped["ai-transcript.md"])).toContain(
      "Consider adding an index"
    );
  });
});
