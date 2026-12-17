import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createWorkspaceDoc,
  ThrottledStreamBroadcaster,
} from "../../../src/client/yjs/doc-store";
import type { AiMessageRecord } from "../../../src/shared/contracts";

describe("Yjs Workspace Data Model & Ephemeral Streaming Isolation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keys files by immutable fileId and preserves Y.Text and Y.UndoManager across renames", () => {
    const ydoc = new Y.Doc();
    const ws = createWorkspaceDoc(ydoc);

    const created = ws.createFile("main.py", "python", "print('v1')\n");
    const yText = ws.getFileText(created.id);
    const undoManager = new Y.UndoManager(yText);

    yText.insert(yText.length, "print('v2')\n");
    ws.renameFile(created.id, "src/app/main.py");

    expect(ws.getFileMeta(created.id)?.path).toBe("src/app/main.py");
    expect(ws.getFileByPath("main.py")).toBeUndefined();
    expect(ws.getFileByPath("src/app/main.py")?.id).toBe(created.id);
    expect(ws.getFileText(created.id)).toBe(yText);
    expect(yText.toString()).toBe("print('v1')\nprint('v2')\n");

    undoManager.undo();
    expect(yText.toString()).toBe("print('v1')\n");
  });

  it("converges deterministically when one peer renames a file while another edits it offline", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const wsA = createWorkspaceDoc(docA);
    const wsB = createWorkspaceDoc(docB);

    const file = wsA.createFile("utils.ts", "typescript", "export const x = 1;\n");
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Offline divergent edits
    wsA.renameFile(file.id, "lib/utils.ts");
    wsA.getFileText(file.id).insert(wsA.getFileText(file.id).length, "export const y = 2;\n");
    wsB.getFileText(file.id).insert(0, "// header\n");

    // Bidirectional sync
    const updateA = Y.encodeStateAsUpdate(docA);
    const updateB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, updateB);
    Y.applyUpdate(docB, updateA);

    expect(wsA.getFileMeta(file.id)?.path).toBe("lib/utils.ts");
    expect(wsB.getFileMeta(file.id)?.path).toBe("lib/utils.ts");
    expect(wsA.getFileText(file.id).toString()).toBe(
      wsB.getFileText(file.id).toString()
    );
    expect(wsA.getFileText(file.id).toString()).toContain("// header\n");
    expect(wsA.getFileText(file.id).toString()).toContain("export const y = 2;");
  });

  it("seeds all four starter templates including schema.sql + query.sql for postgres", () => {
    for (const template of [
      "python",
      "ts-console",
      "react-preview",
      "postgres",
    ] as const) {
      const ydoc = new Y.Doc();
      const ws = createWorkspaceDoc(ydoc);
      ws.seedTemplate(template);

      const meta = ws.getRoomMeta();
      expect(meta?.template).toBe(template);
      expect(meta?.entrypointFileId).toBeTruthy();
      expect(ws.getFileMeta(meta!.entrypointFileId)).toBeDefined();
      expect(ws.listFiles().length).toBeGreaterThan(0);

      if (template === "postgres") {
        expect(ws.getFileByPath("schema.sql")).toBeDefined();
        expect(ws.getFileByPath("query.sql")).toBeDefined();
      }
    }
  });

  it("streams AI chunks strictly through throttled Awareness with zero Y.Doc writes until completion", () => {
    vi.useFakeTimers();
    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    const ws = createWorkspaceDoc(ydoc);

    let docUpdates = 0;
    let awarenessUpdates = 0;
    ydoc.on("update", () => {
      docUpdates += 1;
    });
    awareness.on("change", () => {
      awarenessUpdates += 1;
    });

    const broadcaster = new ThrottledStreamBroadcaster(awareness, 90);
    let accumulated = "";
    for (let i = 0; i < 50; i += 1) {
      accumulated += `tok${i} `;
      broadcaster.pushChunk("msg-1", accumulated, null);
      vi.advanceTimersByTime(10); // 500ms total across 50 chunks
    }

    expect(docUpdates).toBe(0);
    expect(awarenessUpdates).toBeGreaterThan(0);
    expect(awarenessUpdates).toBeLessThanOrEqual(8);

    const finalRecord: AiMessageRecord = {
      id: "msg-1",
      authorClientId: ydoc.clientID,
      role: "assistant",
      content: accumulated.trim(),
      status: "complete",
      createdAt: Date.now(),
      completedAt: Date.now(),
    };
    broadcaster.complete(ydoc, finalRecord);

    expect(docUpdates).toBe(1);
    expect(ws.getAiMessages()).toHaveLength(1);
    expect(ws.getAiMessages()[0].content).toBe(accumulated.trim());
    expect(awareness.getLocalState()?.aiStream ?? null).toBeNull();
  });
});
