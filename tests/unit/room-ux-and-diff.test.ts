import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { EmptyRoomTemplatePicker } from "../../src/client/components/EmptyRoomTemplatePicker";
import { StagedDiffModal } from "../../src/client/components/StagedDiffModal";
import { createWorkspaceDoc } from "../../src/client/yjs/doc-store";
import { computeLineDiff } from "../../src/client/yjs/staged-diff";
import { TEST_IDS } from "../../src/shared/contracts";

describe("LCS Line Diff, StagedDiffModal & Empty Room Template Picker", () => {
  it("highlights only newly inserted lines instead of shifting all subsequent lines", () => {
    const originalLines = Array.from({ length: 10 }, (_, i) => `line_${i + 1}`);
    const oldText = originalLines.join("\n");
    const newText = ["header_line", ...originalLines].join("\n");

    const diff = computeLineDiff(oldText, newText);
    expect(diff.left.every((l) => l.type === "unchanged")).toBe(true);
    expect(diff.left).toHaveLength(10);

    const added = diff.right.filter((l) => l.type === "added");
    const unchanged = diff.right.filter((l) => l.type === "unchanged");
    expect(added).toHaveLength(1);
    expect(added[0].text).toBe("header_line");
    expect(unchanged).toHaveLength(10);
  });

  it("marks modified middle lines as removed/added while preserving surrounding unchanged lines", () => {
    const oldText = "a\nb\nc\nd";
    const newText = "a\nb_mod\nc\nd";

    const diff = computeLineDiff(oldText, newText);
    expect(diff.left.map((l) => [l.type, l.text])).toEqual([
      ["unchanged", "a"],
      ["removed", "b"],
      ["unchanged", "c"],
      ["unchanged", "d"],
    ]);
    expect(diff.right.map((l) => [l.type, l.text])).toEqual([
      ["unchanged", "a"],
      ["added", "b_mod"],
      ["unchanged", "c"],
      ["unchanged", "d"],
    ]);
  });

  it("handles empty-to-non-empty and large files cleanly", () => {
    const emptyDiff = computeLineDiff("", "first\nsecond");
    expect(emptyDiff.right.filter((l) => l.type === "added")).toHaveLength(2);

    const bigOld = Array.from({ length: 650 }, (_, i) => `row_${i}`).join("\n");
    const bigNew = ["prepended", ...bigOld.split("\n")].join("\n");
    const bigDiff = computeLineDiff(bigOld, bigNew);
    expect(bigDiff.right.filter((l) => l.type === "added")).toHaveLength(1);
    expect(bigDiff.right.filter((l) => l.type === "unchanged")).toHaveLength(650);
  });

  it("renders StagedDiffModal with LCS diff styling and required TEST_IDS", () => {
    const html = renderToStaticMarkup(
      createElement(StagedDiffModal, {
        edit: {
          editId: "e-1",
          fileId: "f-1",
          path: "main.py",
          baseSnapshotHash: "0000000000000000",
          proposedContent: "# inserted\nx = 1\ny = 2",
          summary: "Add header comment",
          status: "pending",
          createdAt: 1,
        },
        currentContent: "x = 1\ny = 2",
        onAccept: () => {},
        onReject: () => {},
      })
    );

    expect(html).toContain(TEST_IDS.stagedDiffModal);
    expect(html).toContain(TEST_IDS.stagedDiffSummary);
    expect(html).toContain(TEST_IDS.stagedDiffAcceptBtn);
    expect(html).toContain(TEST_IDS.stagedDiffRejectBtn);
    expect(html).toContain("bg-emerald-500/15");
    expect(html).toContain("# inserted");
  });

  it("renders EmptyRoomTemplatePicker and seeds workspace safely without overwriting", () => {
    const html = renderToStaticMarkup(
      createElement(EmptyRoomTemplatePicker, {
        onSelectTemplate: () => {},
      })
    );

    expect(html).toContain(TEST_IDS.emptyRoomPicker);
    expect(html).toContain(TEST_IDS.emptyRoomSeedBtn("python"));
    expect(html).toContain(TEST_IDS.emptyRoomSeedBtn("ts-console"));
    expect(html).toContain(TEST_IDS.emptyRoomSeedBtn("react-preview"));
    expect(html).toContain(TEST_IDS.emptyRoomSeedBtn("postgres"));

    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);
    expect(ws.listFiles()).toHaveLength(0);
    ws.seedTemplate("postgres");
    expect(ws.listFiles().map((f) => f.path)).toEqual(["query.sql", "schema.sql"]);

    // Second seed call does not overwrite existing files
    ws.seedTemplate("python");
    expect(ws.getRoomMeta()?.template).toBe("postgres");
  });
});
