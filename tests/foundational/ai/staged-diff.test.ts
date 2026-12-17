import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import { createWorkspaceDoc } from "../../../src/client/yjs/doc-store";
import {
  acceptProposedEdit,
  rejectProposedEdit,
  stageProposedEdit,
} from "../../../src/client/yjs/staged-diff";

describe("y-monaco-Safe Staged Diff Workflow", () => {
  it("stages proposed edits without mutating Y.Text and applies 1-click accept in a single transaction preserving RelativePositions", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    const initial = [
      "function add(a: number, b: number) {",
      "  return a - b;",
      "}",
      "const KEEP_ANCHOR = true;",
    ].join("\n");
    const file = ws.createFile("math.ts", "typescript", initial);
    const yText = ws.getFileText(file.id);

    const anchorIndex = initial.indexOf("KEEP_ANCHOR");
    const relPos = Y.createRelativePositionFromTypeIndex(yText, anchorIndex);

    const proposed = [
      "function add(a: number, b: number) {",
      "  return a + b;",
      "}",
      "const KEEP_ANCHOR = true;",
    ].join("\n");

    const staged = stageProposedEdit(ydoc, {
      fileId: file.id,
      proposedContent: proposed,
      summary: "Fix addition operator",
    });

    expect(staged.status).toBe("pending");
    expect(yText.toString()).toBe(initial);

    let updateCount = 0;
    ydoc.on("update", () => {
      updateCount += 1;
    });

    const result = acceptProposedEdit(ydoc, staged.editId);
    expect(result).toEqual({ ok: true });
    expect(updateCount).toBe(1);
    expect(yText.toString()).toBe(proposed);
    expect(ws.proposedEdits.get(staged.editId)?.status).toBe("accepted");

    const absPos = Y.createAbsolutePositionFromRelativePosition(relPos, ydoc);
    expect(absPos).not.toBeNull();
    expect(yText.toString().slice(absPos!.index, absPos!.index + "KEEP_ANCHOR".length)).toBe(
      "KEEP_ANCHOR"
    );
  });

  it("detects concurrent human edits as a conflict unless force-rebased", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    const file = ws.createFile("app.py", "python", "x = 1\n");
    const yText = ws.getFileText(file.id);

    const staged = stageProposedEdit(ydoc, {
      fileId: file.id,
      proposedContent: "x = 2\n",
      summary: "Update x",
    });

    // Human edits the file before clicking Accept
    yText.insert(yText.length, "y = 99\n");

    const conflict = acceptProposedEdit(ydoc, staged.editId);
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.reason).toBe("conflict");
    }
    expect(yText.toString()).toBe("x = 1\ny = 99\n");

    const forced = acceptProposedEdit(ydoc, staged.editId, { force: true });
    expect(forced).toEqual({ ok: true });
    expect(yText.toString()).toBe("x = 2\n");
  });

  it("marks rejected edits without touching Y.Text", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    const file = ws.createFile("app.py", "python", "x = 1\n");

    const staged = stageProposedEdit(ydoc, {
      fileId: file.id,
      proposedContent: "x = 999\n",
      summary: "Bad edit",
    });

    rejectProposedEdit(ydoc, staged.editId);
    expect(ws.proposedEdits.get(staged.editId)?.status).toBe("rejected");
    expect(ws.getFileText(file.id).toString()).toBe("x = 1\n");
  });
});
