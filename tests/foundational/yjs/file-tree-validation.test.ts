import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  createWorkspaceDoc,
  validateWorkspaceFilePath,
} from "../../../src/client/yjs/doc-store";
import { PathTraversalError } from "../../../src/shared/contracts";

describe("Workspace File Tree Validation & Duplicate Path Rejection", () => {
  it("rejects duplicate paths on createFile and renameFile including trimmed and normalized equivalents", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    const main = ws.createFile("main.py", "python", "print('ok')\n");
    const utils = ws.createFile("utils.py", "python", "VALUE = 1\n");

    expect(() => ws.createFile("main.py", "python", "")).toThrow(
      /already exists/i
    );
    expect(() => ws.createFile("  ./main.py  ", "python", "")).toThrow(
      /already exists/i
    );
    expect(() => ws.renameFile(utils.id, "main.py")).toThrow(
      /already exists/i
    );
    expect(() => ws.renameFile(utils.id, "./main.py")).toThrow(
      /already exists/i
    );

    expect(ws.listFiles().map((f) => f.path)).toEqual(["main.py", "utils.py"]);
    expect(ws.getFileMeta(main.id)?.path).toBe("main.py");
    expect(ws.getFileMeta(utils.id)?.path).toBe("utils.py");
  });

  it("rejects empty names, parent traversal, and backslashes while allowing same-path no-op and valid nested renames", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    const file = ws.createFile("helpers.ts", "typescript", "export const n = 1;\n");

    expect(validateWorkspaceFilePath(ws.listFiles(), "   ").ok).toBe(false);
    expect(validateWorkspaceFilePath(ws.listFiles(), "../escape.ts").ok).toBe(
      false
    );
    expect(
      validateWorkspaceFilePath(ws.listFiles(), "src\\bad.ts").ok
    ).toBe(false);

    expect(() => ws.createFile("   ", "typescript", "")).toThrow();
    expect(() => ws.createFile("../escape.ts", "typescript", "")).toThrow(
      PathTraversalError
    );

    // Renaming a file to its own current path is a safe no-op
    ws.renameFile(file.id, "helpers.ts");
    expect(ws.getFileMeta(file.id)?.path).toBe("helpers.ts");

    // Renaming to a normalized nested path preserves fileId and Y.Text
    ws.renameFile(file.id, "src/./lib/helpers.ts");
    expect(ws.getFileMeta(file.id)?.path).toBe("src/lib/helpers.ts");
    expect(ws.getFileText(file.id).toString()).toBe("export const n = 1;\n");
  });
});
