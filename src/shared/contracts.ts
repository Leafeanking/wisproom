export const ROOM_ID_LENGTH = 21;
export const ROOM_TTL_MS = 30 * 60 * 1000;
export const ALARM_RESCHEDULE_THROTTLE_MS = 2 * 60 * 1000;
export const MAX_ROOM_LIFETIME_MS = 12 * 60 * 60 * 1000;
export const MAX_ROOM_CONNECTIONS = 16;
export const MAX_WS_FRAME_BYTES = 512 * 1024;
export const ROOM_URL_REGEX = /^\/r\/([A-Za-z0-9_-]{21})$/;
export const PARTY_SERVER_SLUG = "interview-room";
export const AI_STREAM_THROTTLE_MS = 90;
export const DEFAULT_RELAY_MAX_REQUESTS = 15;
export const DEFAULT_MAX_TOOL_ITERATIONS = 6;

export type RuntimeTemplate =
  | "python"
  | "ts-console"
  | "react-preview"
  | "postgres";

export interface RoomMeta {
  template: RuntimeTemplate;
  entrypointFileId: string;
  createdAt: number;
}

export interface FileMeta {
  id: string;
  path: string;
  language: string;
  createdAt: number;
}

export interface PostgresResultTable {
  columns: string[];
  rows: Array<Array<string | number | boolean | null>>;
  affectedRows?: number;
}

export interface ExecutionLogEntry {
  id: string;
  timestamp: number;
  template: RuntimeTemplate;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  pgTable?: PostgresResultTable;
  timedOut?: boolean;
}

export interface ToolCallTrace {
  id: string;
  name: "read_file" | "run_code" | "edit_file";
  args: Record<string, unknown>;
  resultSummary: string;
}

export interface AiMessageRecord {
  id: string;
  authorClientId: number;
  authorName?: string;
  role: "user" | "assistant";
  prompt?: string;
  content?: string;
  status: "pending" | "claimed" | "complete" | "error" | "aborted";
  claimedBy?: number;
  toolTraces?: ToolCallTrace[];
  proposedEditIds?: string[];
  errorMessage?: string;
  createdAt: number;
  completedAt?: number;
}

export interface ProposedEditRecord {
  editId: string;
  fileId: string;
  path: string;
  baseSnapshotHash: string;
  proposedContent: string;
  summary: string;
  status: "pending" | "accepted" | "rejected";
  authorMessageId?: string;
  createdAt: number;
}

export interface AwarenessUser {
  name: string;
  color: string;
  clientId: number;
}

export interface AwarenessViewport {
  activeFileId: string | null;
  selection?: {
    anchorLine: number;
    anchorColumn: number;
    headLine: number;
    headColumn: number;
  } | null;
  scrollTopLine: number;
  isDriving?: boolean;
}

export interface AwarenessAiRelay {
  relayEnabled: boolean;
  remainingRequests: number;
  hostClientId?: number;
}

export interface AwarenessAiStream {
  messageId: string;
  text: string;
  activeTool?: string | null;
  isThinking?: boolean;
  updatedAt: number;
}

export type ProviderId =
  | "openai"
  | "openrouter"
  | "gemini"
  | "anthropic"
  | "ollama"
  | "custom";

export interface VaultCredentialsInput {
  key: string;
  provider: ProviderId;
  baseUrl: string;
  model: string;
}

export interface VaultMetadata {
  provider: ProviderId;
  baseUrl: string;
  model: string;
}

export interface SandboxInboundMessage {
  type: "ready" | "stdout" | "stderr" | "result" | "error";
  runId: string;
  payload?: string;
  durationMs?: number;
}

export class NotImplementedError extends Error {
  constructor(symbolName: string) {
    super(`NotImplemented: ${symbolName}`);
    this.name = "NotImplementedError";
  }
}

export class VaultLockedError extends Error {
  constructor(message = "BYOK key vault is empty or locked") {
    super(message);
    this.name = "VaultLockedError";
  }
}

export class EndpointPinningError extends Error {
  constructor(message = "Attempted request outside locally pinned BYOK endpoint") {
    super(message);
    this.name = "EndpointPinningError";
  }
}

export class ExecutionTimeoutError extends Error {
  constructor(message = "Execution exceeded hard timeout and was terminated") {
    super(message);
    this.name = "ExecutionTimeoutError";
  }
}

export class ExecutionCancelledError extends Error {
  constructor(message = "Execution stopped by user.") {
    super(message);
    this.name = "ExecutionCancelledError";
  }
}

export class PathTraversalError extends Error {
  constructor(message = "Virtual filesystem path escapes workspace boundary") {
    super(message);
    this.name = "PathTraversalError";
  }
}

export const TEST_IDS = {
  templateSelect: "template-select",
  templateOption: (tpl: RuntimeTemplate) => `template-option-${tpl}` as const,
  createRoomBtn: "create-room-btn",
  roomTemplateBadge: "room-template-badge",
  runCodeBtn: "run-code-btn",
  stopRunBtn: "stop-run-btn",
  vimToggleBtn: "vim-toggle-btn",
  editorThemeSelect: "editor-theme-select",
  followPeerBtn: (clientId: number | string) => `follow-peer-${clientId}` as const,
  followStatusBanner: "follow-status-banner",
  byokOpenModalBtn: "byok-open-modal-btn",
  byokStopRelayBtn: "byok-stop-relay-btn",
  exportMarkdownBtn: "export-markdown-btn",
  exportZipBtn: "export-zip-btn",
  fileTree: "file-tree",
  newFileBtn: "new-file-btn",
  fileItem: (path: string) => `file-item-${path}` as const,
  renameFileInput: "rename-file-input",
  filePresenceDot: "file-presence-dot",
  monacoEditorContainer: "monaco-editor-container",
  diagnosticsPanel: "diagnostics-panel",
  executionOutputConsole: "execution-output-console",
  sqlResultTable: "sql-result-table",
  previewIframe: "preview-iframe",
  byokModal: "byok-modal",
  byokProviderSelect: "byok-provider-select",
  byokBaseUrlInput: "byok-base-url-input",
  byokModelInput: "byok-model-input",
  byokApiKeyInput: "byok-api-key-input",
  byokRelayCheckbox: "byok-relay-checkbox",
  byokBudgetInput: "byok-budget-input",
  byokSaveBtn: "byok-save-btn",
  byokClearBtn: "byok-clear-btn",
  aiRelayBanner: "ai-relay-banner",
  aiChatMessages: "ai-chat-messages",
  aiStreamPreview: "ai-stream-preview",
  aiPromptInput: "ai-prompt-input",
  aiSendBtn: "ai-send-btn",
  stagedDiffModal: "staged-diff-modal",
  stagedDiffSummary: "staged-diff-summary",
  stagedDiffConflictWarning: "staged-diff-conflict-warning",
  stagedDiffAcceptBtn: "staged-diff-accept-btn",
  stagedDiffRejectBtn: "staged-diff-reject-btn",
  joinRoomInput: "join-room-input",
  joinRoomBtn: "join-room-btn",
  joinRoomError: "join-room-error",
  selfIdentityBtn: "self-identity-btn",
  selfIdentityInput: "self-identity-input",
  copyRoomUrlBtn: "copy-room-url-btn",
  activeFileHeader: "active-file-header",
  entrypointIndicator: "entrypoint-indicator",
  fileValidationError: "file-validation-error",
  confirmDeleteFileBtn: "confirm-delete-file-btn",
  cancelDeleteFileBtn: "cancel-delete-file-btn",
  clearOutputBtn: "clear-output-btn",
  previewErrorOverlay: "preview-error-overlay",
  byokValidationError: "byok-validation-error",
  aiStopStreamBtn: "ai-stop-stream-btn",
  aiThinkingIndicator: "ai-thinking-indicator",
  connectionStatusBadge: "connection-status-badge",
  connectionAlertBanner: "connection-alert-banner",
  connectionRetryBtn: "connection-retry-btn",
  emptyRoomPicker: "empty-room-picker",
  emptyRoomSeedBtn: (tpl: RuntimeTemplate) => `empty-room-seed-${tpl}` as const,
} as const;
