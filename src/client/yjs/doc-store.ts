import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  NotImplementedError,
  type AiMessageRecord,
  type ExecutionLogEntry,
  type FileMeta,
  type ProposedEditRecord,
  type RoomMeta,
  type RuntimeTemplate,
} from "../../shared/contracts";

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

export function createWorkspaceDoc(_ydoc: Y.Doc): WorkspaceDoc {
  throw new NotImplementedError("createWorkspaceDoc");
}

export class ThrottledStreamBroadcaster {
  constructor(_awareness: Awareness, _throttleMs?: number) {}

  pushChunk(
    _messageId: string,
    _fullTextSoFar: string,
    _activeTool?: string | null
  ): void {
    throw new NotImplementedError("ThrottledStreamBroadcaster.pushChunk");
  }

  complete(_ydoc: Y.Doc, _finalizeRecord: AiMessageRecord): void {
    throw new NotImplementedError("ThrottledStreamBroadcaster.complete");
  }

  clear(): void {
    throw new NotImplementedError("ThrottledStreamBroadcaster.clear");
  }
}
