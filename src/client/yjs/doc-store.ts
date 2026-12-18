import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  AI_STREAM_THROTTLE_MS,
  type AiMessageRecord,
  type AwarenessAiStream,
  type ExecutionLogEntry,
  type FileMeta,
  type ProposedEditRecord,
  type RoomMeta,
  type RuntimeTemplate,
} from "../../shared/contracts";
import { normalizeVirtualPath } from "../runtimes/sandbox-protocol";

export type FilePathValidationResult =
  | { ok: true; normalizedPath: string }
  | { ok: false; error: string; cause?: Error };

export function validateWorkspaceFilePath(
  files: ReadonlyArray<FileMeta>,
  rawPath: string,
  excludeFileId?: string
): FilePathValidationResult {
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "File name is required." };
  }

  let normalizedPath: string;
  try {
    normalizedPath = normalizeVirtualPath(trimmed);
  } catch (err) {
    const errorObj =
      err instanceof Error ? err : new Error("Invalid file path.");
    return {
      ok: false,
      error: errorObj.message,
      cause: errorObj,
    };
  }

  if (files.some((f) => f.id !== excludeFileId && f.path === normalizedPath)) {
    return { ok: false, error: `File "${normalizedPath}" already exists.` };
  }

  return { ok: true, normalizedPath };
}

export interface WorkspaceDoc {
  readonly ydoc: Y.Doc;
  readonly roomMeta: Y.Map<unknown>;
  readonly filesMeta: Y.Map<FileMeta>;
  readonly executionLog: Y.Array<ExecutionLogEntry>;
  readonly aiMessages: Y.Array<AiMessageRecord>;
  readonly proposedEdits: Y.Map<ProposedEditRecord>;
  getRoomMeta(): RoomMeta | null;
  setRoomMeta(meta: RoomMeta): void;
  seedTemplate(template: RuntimeTemplate): void;
  createFile(path: string, language: string, initialContent?: string): FileMeta;
  renameFile(fileId: string, newPath: string): void;
  deleteFile(fileId: string): void;
  getFileMeta(fileId: string): FileMeta | undefined;
  getFileByPath(path: string): FileMeta | undefined;
  listFiles(): FileMeta[];
  getFileText(fileId: string): Y.Text;
  appendExecutionLog(entry: ExecutionLogEntry): void;
  getExecutionLogs(): ExecutionLogEntry[];
  enqueueAiPrompt(record: AiMessageRecord): void;
  getAiMessages(): AiMessageRecord[];
  getProposedEdits(): ProposedEditRecord[];
}

interface TemplateFileSpec {
  path: string;
  language: string;
  content: string;
  isEntrypoint?: boolean;
}

const TEMPLATE_FILES: Record<RuntimeTemplate, TemplateFileSpec[]> = {
  python: [
    {
      path: "main.py",
      language: "python",
      isEntrypoint: true,
      content: [
        "from utils import greet",
        "",
        "def main() -> None:",
        "    print(greet('WispRoom'))",
        "",
        "if __name__ == '__main__':",
        "    main()",
        "",
      ].join("\n"),
    },
    {
      path: "utils.py",
      language: "python",
      content: [
        "def greet(name: str) -> str:",
        "    return f'Hello, {name}!'",
        "",
      ].join("\n"),
    },
  ],
  "ts-console": [
    {
      path: "index.ts",
      language: "typescript",
      isEntrypoint: true,
      content: [
        'import { sum } from "./math";',
        "",
        "const nums = [2, 4, 6, 8];",
        'console.log("Sum:", sum(nums));',
        "",
      ].join("\n"),
    },
    {
      path: "math.ts",
      language: "typescript",
      content: [
        "export function sum(values: number[]): number {",
        "  return values.reduce((acc, n) => acc + n, 0);",
        "}",
        "",
      ].join("\n"),
    },
  ],
  "react-preview": [
    {
      path: "App.tsx",
      language: "typescript",
      isEntrypoint: true,
      content: [
        'import { useState } from "react";',
        'import "./styles.css";',
        "",
        "export default function App() {",
        "  const [count, setCount] = useState(0);",
        "  return (",
        '    <div className="preview-card">',
        "      <h1>Interactive React Sandbox</h1>",
        "      <p>Count: {count}</p>",
        "      <button onClick={() => setCount((c) => c + 1)}>Increment</button>",
        "    </div>",
        "  );",
        "}",
        "",
      ].join("\n"),
    },
    {
      path: "styles.css",
      language: "css",
      content: [
        "body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 24px; }",
        ".preview-card { border: 1px solid #334155; border-radius: 12px; padding: 20px; max-width: 420px; background: #1e293b; }",
        "button { background: #38bdf8; color: #0f172a; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }",
        "",
      ].join("\n"),
    },
  ],
  postgres: [
    {
      path: "schema.sql",
      language: "sql",
      content: [
        "CREATE TABLE users (",
        "  id INTEGER PRIMARY KEY,",
        "  name TEXT NOT NULL,",
        "  role TEXT NOT NULL",
        ");",
        "",
        "INSERT INTO users (id, name, role) VALUES",
        "  (1, 'Ada Lovelace', 'Staff Engineer'),",
        "  (2, 'Grace Hopper', 'Principal Architect'),",
        "  (3, 'Margaret Hamilton', 'Systems Lead');",
        "",
      ].join("\n"),
    },
    {
      path: "query.sql",
      language: "sql",
      isEntrypoint: true,
      content: [
        "SELECT id, name, role",
        "FROM users",
        "ORDER BY id;",
        "",
      ].join("\n"),
    },
  ],
};

export function createWorkspaceDoc(ydoc: Y.Doc): WorkspaceDoc {
  const roomMeta = ydoc.getMap<unknown>("roomMeta");
  const filesMeta = ydoc.getMap<FileMeta>("filesMeta");
  const executionLog = ydoc.getArray<ExecutionLogEntry>("executionLog");
  const aiMessages = ydoc.getArray<AiMessageRecord>("aiMessages");
  const proposedEdits = ydoc.getMap<ProposedEditRecord>("proposedEdits");

  const getRoomMeta = (): RoomMeta | null => {
    const template = roomMeta.get("template") as RuntimeTemplate | undefined;
    const entrypointFileId = roomMeta.get("entrypointFileId") as
      | string
      | undefined;
    const createdAt = roomMeta.get("createdAt") as number | undefined;
    if (!template || !entrypointFileId) return null;
    return {
      template,
      entrypointFileId,
      createdAt: typeof createdAt === "number" ? createdAt : Date.now(),
    };
  };

  const setRoomMeta = (meta: RoomMeta): void => {
    ydoc.transact(() => {
      roomMeta.set("template", meta.template);
      roomMeta.set("entrypointFileId", meta.entrypointFileId);
      roomMeta.set("createdAt", meta.createdAt);
    });
  };

  const createFileInternal = (
    path: string,
    language: string,
    initialContent = ""
  ): FileMeta => {
    const meta: FileMeta = {
      id: crypto.randomUUID(),
      path,
      language,
      createdAt: Date.now(),
    };
    filesMeta.set(meta.id, meta);
    if (initialContent.length > 0) {
      ydoc.getText(meta.id).insert(0, initialContent);
    }
    return meta;
  };

  const createFile = (
    path: string,
    language: string,
    initialContent = ""
  ): FileMeta => {
    const validation = validateWorkspaceFilePath(listFiles(), path);
    if (!validation.ok) {
      throw validation.cause ?? new Error(validation.error);
    }
    let created!: FileMeta;
    ydoc.transact(() => {
      created = createFileInternal(
        validation.normalizedPath,
        language,
        initialContent
      );
    });
    return created;
  };

  const renameFile = (fileId: string, newPath: string): void => {
    const existing = filesMeta.get(fileId);
    if (!existing) return;
    const validation = validateWorkspaceFilePath(listFiles(), newPath, fileId);
    if (!validation.ok) {
      throw validation.cause ?? new Error(validation.error);
    }
    if (existing.path === validation.normalizedPath) return;
    ydoc.transact(() => {
      filesMeta.set(fileId, {
        ...existing,
        path: validation.normalizedPath,
      });
    });
  };

  const deleteFile = (fileId: string): void => {
    ydoc.transact(() => {
      filesMeta.delete(fileId);
    });
  };

  const getFileMeta = (fileId: string): FileMeta | undefined => {
    return filesMeta.get(fileId);
  };

  const getFileByPath = (path: string): FileMeta | undefined => {
    for (const meta of filesMeta.values()) {
      if (meta.path === path) return meta;
    }
    return undefined;
  };

  const listFiles = (): FileMeta[] => {
    return Array.from(filesMeta.values()).sort((a, b) =>
      a.path.localeCompare(b.path)
    );
  };

  const getFileText = (fileId: string): Y.Text => {
    return ydoc.getText(fileId);
  };

  const seedTemplate = (template: RuntimeTemplate): void => {
    const specs = TEMPLATE_FILES[template];
    ydoc.transact(() => {
      if (filesMeta.size > 0) return;
      let entrypointFileId = "";
      for (const spec of specs) {
        const created = createFileInternal(
          spec.path,
          spec.language,
          spec.content
        );
        if (spec.isEntrypoint || !entrypointFileId) {
          entrypointFileId = created.id;
        }
      }
      roomMeta.set("template", template);
      roomMeta.set("entrypointFileId", entrypointFileId);
      roomMeta.set("createdAt", Date.now());
    });
  };

  const appendExecutionLog = (entry: ExecutionLogEntry): void => {
    ydoc.transact(() => {
      executionLog.push([entry]);
    });
  };

  const getExecutionLogs = (): ExecutionLogEntry[] => {
    return executionLog.toArray();
  };

  const enqueueAiPrompt = (record: AiMessageRecord): void => {
    ydoc.transact(() => {
      aiMessages.push([record]);
    });
  };

  const getAiMessages = (): AiMessageRecord[] => {
    return aiMessages.toArray();
  };

  const getProposedEdits = (): ProposedEditRecord[] => {
    return Array.from(proposedEdits.values()).sort(
      (a, b) => a.createdAt - b.createdAt
    );
  };

  return {
    ydoc,
    roomMeta,
    filesMeta,
    executionLog,
    aiMessages,
    proposedEdits,
    getRoomMeta,
    setRoomMeta,
    seedTemplate,
    createFile,
    renameFile,
    deleteFile,
    getFileMeta,
    getFileByPath,
    listFiles,
    getFileText,
    appendExecutionLog,
    getExecutionLogs,
    enqueueAiPrompt,
    getAiMessages,
    getProposedEdits,
  };
}

export class ThrottledStreamBroadcaster {
  private readonly awareness: Awareness;
  private readonly throttleMs: number;
  private lastEmitTime = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendingState: AwarenessAiStream | null = null;

  constructor(awareness: Awareness, throttleMs = AI_STREAM_THROTTLE_MS) {
    this.awareness = awareness;
    this.throttleMs = throttleMs;
  }

  private flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.pendingState) return;
    this.lastEmitTime = Date.now();
    this.awareness.setLocalStateField("aiStream", this.pendingState);
    this.pendingState = null;
  }

  pushChunk(
    messageId: string,
    fullTextSoFar: string,
    activeTool: string | null = null,
    isThinking = false
  ): void {
    const nextState: AwarenessAiStream = {
      messageId,
      text: fullTextSoFar,
      activeTool,
      ...(isThinking ? { isThinking: true } : {}),
      updatedAt: Date.now(),
    };

    const now = Date.now();
    const elapsed = now - this.lastEmitTime;
    if (this.lastEmitTime === 0 || elapsed >= this.throttleMs) {
      this.pendingState = nextState;
      this.flush();
      return;
    }

    this.pendingState = nextState;
    if (this.timer === null) {
      const remaining = Math.max(1, this.throttleMs - elapsed);
      this.timer = setTimeout(() => {
        this.flush();
      }, remaining);
    }
  }

  complete(ydoc: Y.Doc, finalizeRecord: AiMessageRecord): void {
    this.clear();
    ydoc.transact(() => {
      const aiMessages = ydoc.getArray<AiMessageRecord>("aiMessages");
      const current = aiMessages.toArray();
      const idx = current.findIndex((m) => m.id === finalizeRecord.id);
      if (idx >= 0) {
        aiMessages.delete(idx, 1);
        aiMessages.insert(idx, [finalizeRecord]);
      } else {
        aiMessages.push([finalizeRecord]);
      }
    });
  }

  clear(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pendingState = null;
    this.awareness.setLocalStateField("aiStream", null);
  }
}
