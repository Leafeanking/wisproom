import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  FileArchive,
  KeyRound,
  Palette,
  Play,
  Radio,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";
import {
  DEFAULT_MAX_TOOL_ITERATIONS,
  DEFAULT_RELAY_MAX_REQUESTS,
  PARTY_SERVER_SLUG,
  TEST_IDS,
  type AiMessageRecord,
  type AwarenessAiRelay,
  type AwarenessAiStream,
  type AwarenessUser,
  type ExecutionLogEntry,
  type FileMeta,
  type ProposedEditRecord,
  type RuntimeTemplate,
} from "../../shared/contracts";
import { runAgentTurn } from "../ai/agent-loop";
import { TabRelayController } from "../ai/tab-relay";
import { buildMarkdownExport, buildZipExport } from "../export/exporter";
import { getMonacoLanguageForPath } from "../intel/monaco-setup";
import {
  DEFAULT_EDITOR_THEME,
  EDITOR_THEMES,
  isEditorThemeId,
  type EditorThemeId,
} from "../intel/monaco-themes";
import { runPostgresWorkspace, stopPostgresRun } from "../runtimes/postgres/postgres-runner";
import {
  disposePythonPool,
  runPythonWorkspace,
  stopPythonRun,
} from "../runtimes/python/python-runner";
import { buildReactPreviewBundle } from "../runtimes/react-preview/preview-builder";
import { runTsConsoleWorkspace, stopTsSandboxRun } from "../runtimes/ts-console/sandbox-runner";
import {
  executeVaultFetch,
  getVaultMetadata,
  hasVaultCredentials,
} from "../vault/key-vault";
import { createWorkspaceDoc } from "../yjs/doc-store";
import {
  deriveConnectionUiState,
  type WsConnectionStatus,
} from "../yjs/connection-status";
import {
  FollowModeController,
  type LocalInteractionReason,
} from "../yjs/follow-mode";
import { acceptProposedEdit, rejectProposedEdit } from "../yjs/staged-diff";
import { AiChatPanel } from "./AiChatPanel";
import { ByokModal } from "./ByokModal";
import {
  CollaborativeEditor,
  type EditorDiagnosticItem,
} from "./CollaborativeEditor";
import { EmptyRoomTemplatePicker } from "./EmptyRoomTemplatePicker";
import { FileTree } from "./FileTree";
import { OutputDock } from "./OutputDock";
import { StagedDiffModal } from "./StagedDiffModal";
import { WispRoomLogo } from "./WispRoomLogo";

const PEER_COLORS = [
  "#38bdf8",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
  "#fb7185",
];

function triggerDownload(filename: string, data: BlobPart, mime: string): void {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface RoomViewProps {
  roomId: string;
  initialTemplate?: RuntimeTemplate;
  onNavigateHome: () => void;
}

export function RoomView({
  roomId,
  initialTemplate,
  onNavigateHome,
}: RoomViewProps) {
  const ydoc = useMemo(() => new Y.Doc(), [roomId]);
  const ws = useMemo(() => createWorkspaceDoc(ydoc), [ydoc]);

  const [files, setFiles] = useState<FileMeta[]>([]);
  const [template, setTemplate] = useState<RuntimeTemplate>(
    initialTemplate ?? "python"
  );
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [logs, setLogs] = useState<ExecutionLogEntry[]>([]);
  const [aiMessages, setAiMessages] = useState<AiMessageRecord[]>([]);
  const [proposedEdits, setProposedEdits] = useState<ProposedEditRecord[]>([]);
  const [diagnostics, setDiagnostics] = useState<EditorDiagnosticItem[]>([]);
  const [peers, setPeers] = useState<AwarenessUser[]>([]);
  const [presenceByFile, setPresenceByFile] = useState<
    Map<string, AwarenessUser[]>
  >(new Map());
  const [followingClientId, setFollowingClientId] = useState<number | null>(
    null
  );
  const [scrollTargetLine, setScrollTargetLine] = useState<number | null>(null);
  const [activeStreams, setActiveStreams] = useState<AwarenessAiStream[]>([]);
  const [activeRelayHost, setActiveRelayHost] =
    useState<AwarenessAiRelay | null>(null);
  const [vimEnabled, setVimEnabled] = useState(false);
  const [editorTheme, setEditorTheme] =
    useState<EditorThemeId>(DEFAULT_EDITOR_THEME);
  const [isRunning, setIsRunning] = useState(false);
  const [byokOpen, setByokOpen] = useState(false);
  const [hasLocalKey, setHasLocalKey] = useState(() => hasVaultCredentials());
  const [relayEnabled, setRelayEnabled] = useState(false);
  const [relayBudget, setRelayBudget] = useState(DEFAULT_RELAY_MAX_REQUESTS);
  const [selectedEditId, setSelectedEditId] = useState<string | null>(null);
  const [dismissedEditIds, setDismissedEditIds] = useState<Set<string>>(
    () => new Set()
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [previewPayload, setPreviewPayload] = useState<{
    runId: string;
    code: string;
    css: string;
  } | null>(null);
  const [previewCompileError, setPreviewCompileError] = useState<string | null>(
    null
  );
  const [localDisplayName, setLocalDisplayName] = useState<string>(
    () => `Peer-${String(ydoc.clientID).slice(-4)}`
  );
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [identityDraft, setIdentityDraft] = useState("");
  const [localAiStreaming, setLocalAiStreaming] = useState(false);
  const [legalNoticeDismissed, setLegalNoticeDismissed] = useState(false);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>("connecting");
  const [isSynced, setIsSynced] = useState(false);
  const [lastClose, setLastClose] = useState<{
    code: number | null;
    reason: string;
  }>({ code: null, reason: "" });

  const [providerAwareness, setProviderAwareness] =
    useState<YProvider["awareness"] | null>(null);
  const providerRef = useRef<YProvider | null>(null);
  const followCtrlRef = useRef<FollowModeController | null>(null);
  const relayCtrlRef = useRef<TabRelayController | null>(null);
  const localAiAbortRef = useRef<AbortController | null>(null);
  const isRunningRef = useRef(false);
  const activeFileIdRef = useRef<string | null>(activeFileId);
  activeFileIdRef.current = activeFileId;
  const localDisplayNameRef = useRef(localDisplayName);
  localDisplayNameRef.current = localDisplayName;
  const localColor = PEER_COLORS[ydoc.clientID % PEER_COLORS.length];

  const getActiveAndEntrypointPaths = useCallback(
    (targetActiveFileId?: string | null) => {
      const meta = ws.getRoomMeta();
      const fileList = ws.listFiles();
      const activeId = targetActiveFileId ?? activeFileIdRef.current;
      const activeMeta = activeId ? ws.getFileMeta(activeId) : undefined;
      const entryMeta =
        (meta?.entrypointFileId
          ? ws.getFileMeta(meta.entrypointFileId)
          : undefined) ?? fileList[0];
      return {
        activeFilePath: activeMeta?.path ?? null,
        entrypointPath: entryMeta?.path ?? null,
      };
    },
    [ws]
  );

  const executeActiveRuntime = useCallback(
    async (draftOverrides?: Record<string, string>): Promise<ExecutionLogEntry> => {
      const meta = ws.getRoomMeta();
      const activeTemplate: RuntimeTemplate =
        meta?.template ?? initialTemplate ?? "python";
      const fileList = ws.listFiles();

      const filesByPath = new Map<string, string>();
      for (const f of fileList) {
        filesByPath.set(f.path, ws.getFileText(f.id).toString());
      }
      if (draftOverrides) {
        for (const [overridePath, content] of Object.entries(draftOverrides)) {
          filesByPath.set(overridePath, content);
        }
      }

      const entryMeta =
        (meta?.entrypointFileId ? ws.getFileMeta(meta.entrypointFileId) : undefined) ??
        fileList[0];
      const entryPath = entryMeta?.path ?? "main.py";

      if (activeTemplate === "python") {
        return runPythonWorkspace({
          filesByPath,
          entrypointPath: entryPath,
        });
      }

      if (activeTemplate === "ts-console") {
        return runTsConsoleWorkspace({
          filesByPath,
          entrypointPath: entryPath,
        });
      }

      if (activeTemplate === "react-preview") {
        const startedAt = Date.now();
        const runId = crypto.randomUUID();
        try {
          const built = await buildReactPreviewBundle({
            filesByPath,
            entrypointPath: entryPath,
          });
          setPreviewCompileError(null);
          setPreviewPayload({
            runId,
            code: built.code,
            css: built.css,
          });
          return {
            id: runId,
            timestamp: startedAt,
            template: "react-preview",
            stdout: "React preview bundle compiled.\n",
            stderr: built.warnings.join("\n"),
            exitCode: 0,
            durationMs: Math.max(1, Date.now() - startedAt),
          };
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          setPreviewCompileError(errMsg);
          return {
            id: runId,
            timestamp: startedAt,
            template: "react-preview",
            stdout: "",
            stderr: errMsg,
            exitCode: 1,
            durationMs: Math.max(1, Date.now() - startedAt),
          };
        }
      }

      const schemaSql = filesByPath.get("schema.sql") ?? "";
      const querySql = filesByPath.get("query.sql") ?? "";
      return runPostgresWorkspace({
        schemaSql,
        querySql,
      });
    },
    [ws, initialTemplate]
  );

  // Connect YProvider + FollowMode + TabRelay
  useEffect(() => {
    const provider = new YProvider(window.location.host, roomId, ydoc, {
      party: PARTY_SERVER_SLUG,
      disableBc: true,
    });
    providerRef.current = provider;
    setProviderAwareness(provider.awareness);

    provider.awareness.setLocalStateField("user", {
      name: localDisplayNameRef.current,
      color: localColor,
      clientId: ydoc.clientID,
    });

    const syncReactState = () => {
      const nextFiles = ws.listFiles();
      setFiles(nextFiles);
      const roomMeta = ws.getRoomMeta();
      if (roomMeta?.template) {
        setTemplate(roomMeta.template);
      }
      setLogs(ws.getExecutionLogs());
      setAiMessages(ws.getAiMessages());
      setProposedEdits(ws.getProposedEdits());

      if (
        (!activeFileIdRef.current ||
          !nextFiles.some((f) => f.id === activeFileIdRef.current)) &&
        nextFiles.length > 0
      ) {
        const preferredId =
          roomMeta?.entrypointFileId &&
          nextFiles.some((f) => f.id === roomMeta.entrypointFileId)
            ? roomMeta.entrypointFileId
            : nextFiles[0].id;
        setActiveFileId(preferredId);
        provider.awareness.setLocalStateField("viewport", {
          activeFileId: preferredId,
          scrollTopLine: 1,
        });
      }
    };

    const followCtrl = new FollowModeController(provider.awareness, {
      onSyncViewport: ({ activeFileId: targetFileId, scrollTopLine }) => {
        setActiveFileId(targetFileId);
        setScrollTargetLine(scrollTopLine);
      },
      onDetach: () => {
        setFollowingClientId(null);
      },
    });
    followCtrlRef.current = followCtrl;

    const relayCtrl = new TabRelayController({
      ydoc,
      awareness: provider.awareness,
      executeTurn: async (msg, signal) => {
        const meta = getVaultMetadata();
        if (!meta) return;
        const authorViewport = (
          provider.awareness.getStates().get(msg.authorClientId) as
            | { viewport?: { activeFileId?: string | null } }
            | undefined
        )?.viewport;
        const { activeFilePath, entrypointPath } = getActiveAndEntrypointPaths(
          authorViewport?.activeFileId ?? null
        );
        await runAgentTurn({
          ydoc,
          awareness: provider.awareness,
          messageId: `reply-${msg.id}`,
          prompt: msg.prompt ?? "",
          maxToolIterations: DEFAULT_MAX_TOOL_ITERATIONS,
          signal,
          vaultFetch: executeVaultFetch,
          metadata: meta,
          runCodeExecutor: executeActiveRuntime,
          activeFilePath,
          entrypointPath,
          excludeUserMessageId: msg.id,
        });
      },
    });
    relayCtrlRef.current = relayCtrl;

    const handleAwarenessChange = () => {
      const nextPeers: AwarenessUser[] = [];
      const nextStreams: AwarenessAiStream[] = [];
      let foundRelay: AwarenessAiRelay | null = null;

      for (const [cid, raw] of provider.awareness.getStates().entries()) {
        const state = raw as {
          user?: AwarenessUser;
          aiStream?: AwarenessAiStream | null;
          aiRelay?: AwarenessAiRelay | null;
        };
        if (state.user) {
          nextPeers.push({
            ...state.user,
            clientId:
              typeof state.user.clientId === "number" ? state.user.clientId : cid,
          });
        }
        if (state.aiStream) {
          nextStreams.push(state.aiStream);
        }
        if (state.aiRelay?.relayEnabled) {
          foundRelay = state.aiRelay;
        }
      }

      setPeers(nextPeers);
      setActiveStreams(nextStreams);
      setActiveRelayHost(foundRelay);
      setPresenceByFile(followCtrl.getFilePresence());
      setFollowingClientId(followCtrl.getFollowingClientId());
      setRelayEnabled(relayCtrl.isRelayEnabled());
      setRelayBudget(relayCtrl.getRemainingRequests());
    };

    const handleSync = (synced: boolean) => {
      setIsSynced(synced);
      if (!synced) return;
      if (initialTemplate && ws.listFiles().length === 0) {
        ws.seedTemplate(initialTemplate);
      }
      syncReactState();
    };

    const handleStatus = (ev: { status: WsConnectionStatus }) => {
      setWsStatus(ev.status);
      if (ev.status === "connected") {
        setLastClose((prev) =>
          prev.code === 1009 ? prev : { code: null, reason: "" }
        );
        try {
          if (provider.ws?.readyState === WebSocket.OPEN) {
            // Query existing peers' awareness (messageQueryAwareness = 3)
            provider.ws.send(new Uint8Array([3]));
          }
        } catch {
          // Ignore transient send failure during handshake
        }
      }
    };

    const handleConnectionClose = (event: CloseEvent | null) => {
      if (!event) return;
      const closeInfo = {
        code: typeof event.code === "number" ? event.code : null,
        reason: typeof event.reason === "string" ? event.reason : "",
      };
      setLastClose(closeInfo);
      const nextUi = deriveConnectionUiState({
        wsStatus: "disconnected",
        isSynced: false,
        lastCloseCode: closeInfo.code,
        lastCloseReason: closeInfo.reason,
      });
      if (nextUi.shouldStopReconnect) {
        provider.disconnect();
      }
    };

    const handlePageHide = () => {
      provider.awareness.setLocalState(null);
    };

    provider.on("sync", handleSync);
    provider.on("status", handleStatus);
    provider.on("connection-close", handleConnectionClose);
    provider.awareness.on("change", handleAwarenessChange);
    ydoc.on("afterTransaction", syncReactState);
    window.addEventListener("pagehide", handlePageHide);
    syncReactState();
    handleAwarenessChange();

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      provider.off("sync", handleSync);
      provider.off("status", handleStatus);
      provider.off("connection-close", handleConnectionClose);
      provider.awareness.off("change", handleAwarenessChange);
      ydoc.off("afterTransaction", syncReactState);
      relayCtrl.destroy();
      followCtrl.destroy();
      provider.awareness.setLocalState(null);
      provider.destroy();
      localAiAbortRef.current?.abort();
      disposePythonPool();
      stopTsSandboxRun();
      stopPostgresRun();
    };
  }, [
    roomId,
    ydoc,
    ws,
    localColor,
    initialTemplate,
    executeActiveRuntime,
    getActiveAndEntrypointPaths,
  ]);

  useEffect(() => {
    providerRef.current?.awareness.setLocalStateField("user", {
      name: localDisplayName,
      color: localColor,
      clientId: ydoc.clientID,
    });
  }, [localDisplayName, localColor, ydoc]);

  // Compile initial React preview once files hydrate
  useEffect(() => {
    const meta = ws.getRoomMeta();
    if (
      meta?.template !== "react-preview" ||
      template !== "react-preview" ||
      files.length === 0 ||
      previewPayload
    ) {
      return;
    }
    void executeActiveRuntime();
  }, [ws, template, files.length, previewPayload, executeActiveRuntime]);

  const handleSelectFile = (fileId: string) => {
    followCtrlRef.current?.notifyLocalInteraction("tab-switch");
    setActiveFileId(fileId);
    providerRef.current?.awareness.setLocalStateField("viewport", {
      activeFileId: fileId,
      scrollTopLine: 1,
    });
  };

  const handleScrollLineChange = useCallback((line: number) => {
    const fileId = activeFileIdRef.current;
    if (!fileId) return;
    providerRef.current?.awareness.setLocalStateField("viewport", {
      activeFileId: fileId,
      scrollTopLine: line,
    });
  }, []);

  const handleLocalInteraction = useCallback((reason: LocalInteractionReason) => {
    followCtrlRef.current?.notifyLocalInteraction(reason);
  }, []);

  const handleRunCode = async () => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    setIsRunning(true);
    try {
      const result = await executeActiveRuntime();
      ws.appendExecutionLog(result);
    } finally {
      isRunningRef.current = false;
      setIsRunning(false);
    }
  };

  const handleStopRun = () => {
    stopPythonRun();
    stopTsSandboxRun();
    stopPostgresRun();
    isRunningRef.current = false;
    setIsRunning(false);
  };

  const handlePreviewConsole = useCallback(
    (kind: "stdout" | "stderr", text: string) => {
      ws.appendExecutionLog({
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        template: "react-preview",
        stdout: kind === "stdout" ? text : "",
        stderr: kind === "stderr" ? text : "",
        exitCode: kind === "stderr" ? 1 : 0,
        durationMs: 1,
      });
    },
    [ws]
  );

  const handleSendPrompt = async (promptText: string) => {
    const userMsg: AiMessageRecord = {
      id: crypto.randomUUID(),
      authorClientId: ydoc.clientID,
      authorName: localDisplayNameRef.current,
      role: "user",
      prompt: promptText,
      status:
        relayEnabled || activeRelayHost?.relayEnabled ? "pending" : "complete",
      createdAt: Date.now(),
    };
    ws.enqueueAiPrompt(userMsg);

    // If local vault has a key and relay mode is not handling it, execute directly
    const localMeta = getVaultMetadata();
    if (localMeta && !relayEnabled && !activeRelayHost?.relayEnabled) {
      const awareness = providerRef.current?.awareness;
      if (!awareness) return;
      localAiAbortRef.current?.abort();
      const controller = new AbortController();
      localAiAbortRef.current = controller;
      setLocalAiStreaming(true);
      const { activeFilePath, entrypointPath } = getActiveAndEntrypointPaths();
      try {
        await runAgentTurn({
          ydoc,
          awareness,
          messageId: `reply-${userMsg.id}`,
          prompt: promptText,
          maxToolIterations: DEFAULT_MAX_TOOL_ITERATIONS,
          signal: controller.signal,
          vaultFetch: executeVaultFetch,
          metadata: localMeta,
          runCodeExecutor: executeActiveRuntime,
          activeFilePath,
          entrypointPath,
          excludeUserMessageId: userMsg.id,
        });
      } finally {
        if (localAiAbortRef.current === controller) {
          localAiAbortRef.current = null;
          setLocalAiStreaming(false);
        }
      }
    }
  };

  const handleStopAiStream = () => {
    localAiAbortRef.current?.abort();
    relayCtrlRef.current?.abortActiveTurns();
  };

  const commitIdentityDraft = () => {
    const trimmed = identityDraft.trim().slice(0, 24);
    if (trimmed.length > 0) {
      setLocalDisplayName(trimmed);
    }
    setEditingIdentity(false);
  };

  const pendingEdits = proposedEdits.filter((e) => e.status === "pending");
  const activeModalEdit =
    (selectedEditId
      ? pendingEdits.find((e) => e.editId === selectedEditId)
      : pendingEdits.find((e) => !dismissedEditIds.has(e.editId))) ?? null;
  const { entrypointPath } = getActiveAndEntrypointPaths();

  const activeModalFileContent = activeModalEdit
    ? ws.getFileText(activeModalEdit.fileId).toString()
    : "";

  const connectionUi = deriveConnectionUiState({
    wsStatus,
    isSynced,
    lastCloseCode: lastClose.code,
    lastCloseReason: lastClose.reason,
  });

  const handleRetryConnection = () => {
    setLastClose({ code: null, reason: "" });
    setWsStatus("connecting");
    void providerRef.current?.connect();
  };

  const showEmptyRoomPicker =
    isSynced && files.length === 0 && !initialTemplate;

  return (
    <div className="h-screen w-screen overflow-hidden bg-neutral-950 text-neutral-100 flex flex-col">
      <header className="h-12 shrink-0 px-3 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onNavigateHome}
            aria-label="WispRoom"
            className="flex items-center text-neutral-100 hover:text-white transition-opacity hover:opacity-90 cursor-pointer shrink-0"
          >
            <WispRoomLogo className="h-7 w-auto" aria-hidden="true" />
          </button>

          <span
            data-testid={TEST_IDS.roomTemplateBadge}
            className="text-[11px] font-mono px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-sky-300"
          >
            {template}
          </span>

          <span
            data-testid={TEST_IDS.connectionStatusBadge}
            className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded border ${
              connectionUi.tone === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : connectionUi.tone === "error"
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connectionUi.tone === "ok"
                  ? "bg-emerald-400"
                  : connectionUi.tone === "error"
                    ? "bg-rose-400"
                    : "bg-amber-400 animate-pulse"
              }`}
              aria-hidden="true"
            />
            {connectionUi.pillLabel}
          </span>

          <button
            type="button"
            data-testid={TEST_IDS.copyRoomUrlBtn}
            title="Copy room invite URL"
            aria-label={copiedLink ? "Copied room link" : "Copy room invite URL"}
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href);
              setCopiedLink(true);
              setTimeout(() => setCopiedLink(false), 1500);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-neutral-200 cursor-pointer"
          >
            {copiedLink ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{roomId.slice(0, 8)}…</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid={TEST_IDS.runCodeBtn}
            onClick={() => void handleRunCode()}
            disabled={isRunning}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-semibold text-xs cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {isRunning ? "Running…" : "Run"}
          </button>

          <button
            type="button"
            data-testid={TEST_IDS.stopRunBtn}
            onClick={handleStopRun}
            disabled={!isRunning}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-800 text-neutral-300 hover:bg-neutral-800 disabled:opacity-40 text-xs cursor-pointer"
          >
            <Square className="h-3 w-3 fill-current" />
            Stop
          </button>

          <button
            type="button"
            data-testid={TEST_IDS.vimToggleBtn}
            aria-pressed={vimEnabled}
            onClick={() => setVimEnabled((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
              vimEnabled
                ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                : "border-neutral-800 text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <Terminal className="h-3 w-3" />
            Vim
          </button>

          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700 text-xs">
            <Palette className="h-3 w-3 text-neutral-400 pointer-events-none" />
            <select
              data-testid={TEST_IDS.editorThemeSelect}
              aria-label="Editor color theme"
              title="Editor color theme"
              value={editorTheme}
              onChange={(e) => {
                if (isEditorThemeId(e.target.value)) {
                  setEditorTheme(e.target.value);
                }
              }}
              className="bg-transparent text-neutral-200 focus:outline-none cursor-pointer"
            >
              <optgroup label="Dark" className="bg-neutral-900 text-neutral-200">
                {EDITOR_THEMES.filter((t) => t.group === "dark").map((t) => (
                  <option
                    key={t.id}
                    value={t.id}
                    className="bg-neutral-900 text-neutral-200"
                  >
                    {t.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Light" className="bg-neutral-900 text-neutral-200">
                {EDITOR_THEMES.filter((t) => t.group === "light").map((t) => (
                  <option
                    key={t.id}
                    value={t.id}
                    className="bg-neutral-900 text-neutral-200"
                  >
                    {t.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2">
          {editingIdentity ? (
            <input
              type="text"
              name="selfDisplayName"
              aria-label="Your display name"
              data-testid={TEST_IDS.selfIdentityInput}
              autoFocus
              maxLength={24}
              value={identityDraft}
              onChange={(e) => setIdentityDraft(e.target.value)}
              onBlur={commitIdentityDraft}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitIdentityDraft();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingIdentity(false);
                }
              }}
              className="w-32 px-2 py-0.5 rounded-full text-[11px] bg-neutral-900 border border-sky-500 text-neutral-100 focus:outline-none"
            />
          ) : (
            <button
              type="button"
              data-testid={TEST_IDS.selfIdentityBtn}
              title="Edit your display name (kept in memory only)"
              onClick={() => {
                setIdentityDraft(localDisplayName);
                setEditingIdentity(true);
              }}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] border border-neutral-800 bg-neutral-900 text-neutral-200 hover:border-neutral-700 cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: localColor }}
              />
              <span className="max-w-28 truncate">{localDisplayName}</span>
            </button>
          )}

          <div className="hidden md:flex items-center gap-1">
            {peers
              .filter((p) => p.clientId !== ydoc.clientID)
              .map((peer) => {
                const isFollowing = followingClientId === peer.clientId;
                return (
                  <button
                    key={peer.clientId}
                    type="button"
                    data-testid={TEST_IDS.followPeerBtn(peer.clientId)}
                    onClick={() => {
                      if (isFollowing) {
                        followCtrlRef.current?.unfollow();
                        setFollowingClientId(null);
                      } else {
                        followCtrlRef.current?.follow(peer.clientId);
                        setFollowingClientId(peer.clientId);
                      }
                    }}
                    title={`Follow ${peer.name}`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border cursor-pointer ${
                      isFollowing
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: peer.color }}
                    />
                    <Eye className="h-3 w-3" />
                    <span>{peer.name}</span>
                  </button>
                );
              })}
          </div>

          {followingClientId !== null && (
            <span
              data-testid={TEST_IDS.followStatusBanner}
              className="text-[11px] px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200"
            >
              Following peer
            </span>
          )}

          {relayEnabled && (
            <button
              type="button"
              data-testid={TEST_IDS.byokStopRelayBtn}
              onClick={() => {
                relayCtrlRef.current?.revokeRelay();
                setRelayEnabled(false);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 text-xs cursor-pointer"
            >
              <Radio className="h-3 w-3" />
              Stop Relay
            </button>
          )}

          <button
            type="button"
            data-testid={TEST_IDS.byokOpenModalBtn}
            onClick={() => setByokOpen(true)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
              hasLocalKey
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>BYOK</span>
          </button>

          <button
            type="button"
            data-testid={TEST_IDS.exportMarkdownBtn}
            onClick={() =>
              triggerDownload(
                `wisproom-${roomId}.md`,
                buildMarkdownExport(ydoc),
                "text/markdown;charset=utf-8"
              )
            }
            title="Export Markdown report"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-800 text-neutral-300 hover:bg-neutral-900 text-xs cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">.md</span>
          </button>

          <button
            type="button"
            data-testid={TEST_IDS.exportZipBtn}
            onClick={() => {
              const bytes = buildZipExport(ydoc);
              const copy = new Uint8Array(bytes.byteLength);
              copy.set(bytes);
              triggerDownload(
                `wisproom-${roomId}.zip`,
                copy.buffer,
                "application/zip"
              );
            }}
            title="Export ZIP archive"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-800 text-neutral-300 hover:bg-neutral-900 text-xs cursor-pointer"
          >
            <FileArchive className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">.zip</span>
          </button>
        </div>
      </header>

      {!legalNoticeDismissed && (
        <div
          role="region"
          aria-label="Terms and privacy notice"
          className="px-3 py-1.5 bg-neutral-900/90 border-b border-neutral-800 flex items-center justify-between gap-3 text-[11px] text-neutral-300"
        >
          <p className="truncate">
            Experimental tech demo · Idle rooms auto-delete after ~30m (12h max
            session). By participating in this room, you agree to our{" "}
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:text-sky-300 underline"
            >
              Terms of Service
            </a>{" "}
            and{" "}
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:text-sky-300 underline"
            >
              Privacy Policy
            </a>
            .
          </p>
          <button
            type="button"
            aria-label="Dismiss legal notice"
            onClick={() => setLegalNoticeDismissed(true)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-neutral-700 bg-neutral-950 hover:bg-neutral-800 text-neutral-200 shrink-0 cursor-pointer"
          >
            <span>Got it</span>
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {connectionUi.bannerMessage && (
        <div
          role="alert"
          data-testid={TEST_IDS.connectionAlertBanner}
          className={`px-3 py-1.5 border-b flex items-center justify-between gap-3 text-xs ${
            connectionUi.tone === "error"
              ? "bg-rose-500/15 border-rose-500/30 text-rose-200"
              : "bg-amber-500/15 border-amber-500/30 text-amber-200"
          }`}
        >
          <span>{connectionUi.bannerMessage}</span>
          <div className="flex items-center gap-2 shrink-0">
            {connectionUi.canManualRetry && (
              <button
                type="button"
                data-testid={TEST_IDS.connectionRetryBtn}
                onClick={handleRetryConnection}
                className="px-2 py-0.5 rounded border border-current/30 bg-black/20 hover:bg-black/40 text-[11px] font-medium cursor-pointer"
              >
                Retry
              </button>
            )}
            {lastClose.code === 1009 && (
              <button
                type="button"
                aria-label="Dismiss frame size warning"
                onClick={() => setLastClose({ code: null, reason: "" })}
                className="p-0.5 rounded hover:bg-black/20 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="relative flex-1 min-h-0">
        {showEmptyRoomPicker && (
          <EmptyRoomTemplatePicker
            onSelectTemplate={(tpl) => {
              ws.seedTemplate(tpl);
              setTemplate(tpl);
            }}
          />
        )}
        <PanelGroup direction="horizontal">
          <Panel defaultSize={18} minSize={12}>
            <FileTree
              files={files}
              activeFileId={activeFileId}
              presenceByFile={presenceByFile}
              onSelectFile={handleSelectFile}
              onCreateFile={(path) => {
                const created = ws.createFile(
                  path,
                  getMonacoLanguageForPath(path),
                  ""
                );
                handleSelectFile(created.id);
              }}
              onRenameFile={(fileId, newPath) => ws.renameFile(fileId, newPath)}
              onDeleteFile={(fileId) => ws.deleteFile(fileId)}
            />
          </Panel>

          <PanelResizeHandle className="w-1 bg-neutral-900 hover:bg-sky-500/60 transition-colors" />

          <Panel defaultSize={54} minSize={30}>
            <PanelGroup direction="vertical">
              <Panel defaultSize={65} minSize={25}>
                {providerAwareness && (
                  <CollaborativeEditor
                    ydoc={ydoc}
                    awareness={providerAwareness}
                    files={files}
                    activeFileId={activeFileId}
                    template={template}
                    entrypointPath={entrypointPath ?? undefined}
                    vimEnabled={vimEnabled}
                    editorTheme={editorTheme}
                    scrollTargetLine={scrollTargetLine}
                    onLocalInteraction={handleLocalInteraction}
                    onScrollLineChange={handleScrollLineChange}
                    onDiagnosticsChange={setDiagnostics}
                    onRunShortcut={() => void handleRunCode()}
                  />
                )}
              </Panel>

              <PanelResizeHandle className="h-1 bg-neutral-900 hover:bg-sky-500/60 transition-colors" />

              <Panel defaultSize={35} minSize={15}>
                <OutputDock
                  template={template}
                  logs={logs}
                  diagnostics={diagnostics}
                  previewPayload={previewPayload}
                  previewCompileError={previewCompileError}
                  isRunning={isRunning}
                  onPreviewConsole={handlePreviewConsole}
                />
              </Panel>
            </PanelGroup>
          </Panel>

          <PanelResizeHandle className="w-1 bg-neutral-900 hover:bg-sky-500/60 transition-colors" />

          <Panel defaultSize={28} minSize={18}>
            <AiChatPanel
              messages={aiMessages}
              activeStreams={activeStreams}
              activeRelayHost={activeRelayHost}
              hasLocalKey={hasLocalKey}
              isStreaming={
                localAiStreaming || (relayEnabled && activeStreams.length > 0)
              }
              pendingEdits={pendingEdits}
              onSendPrompt={(p) => void handleSendPrompt(p)}
              onStopStream={handleStopAiStream}
              onOpenByokModal={() => setByokOpen(true)}
              onOpenStagedEdit={(id) => {
                setDismissedEditIds((prev) => {
                  const next = new Set(prev);
                  next.delete(id);
                  return next;
                });
                setSelectedEditId(id);
              }}
            />
          </Panel>
        </PanelGroup>
      </div>

      <ByokModal
        open={byokOpen}
        initialRelayEnabled={relayEnabled}
        initialBudget={relayBudget}
        onClose={() => setByokOpen(false)}
        onSaveVault={(enableRelay, budget) => {
          setHasLocalKey(hasVaultCredentials());
          if (enableRelay) {
            relayCtrlRef.current?.enableRelay(budget);
            setRelayEnabled(true);
            setRelayBudget(budget);
          } else {
            relayCtrlRef.current?.revokeRelay();
            setRelayEnabled(false);
          }
        }}
        onClearVault={() => {
          setHasLocalKey(false);
          relayCtrlRef.current?.revokeRelay();
          setRelayEnabled(false);
        }}
      />

      <StagedDiffModal
        edit={activeModalEdit}
        currentContent={activeModalFileContent}
        onAccept={(editId, force) => {
          acceptProposedEdit(ydoc, editId, { force });
          setSelectedEditId(null);
        }}
        onReject={(editId) => {
          rejectProposedEdit(ydoc, editId);
          setSelectedEditId(null);
        }}
        onClose={() => {
          if (activeModalEdit) {
            setDismissedEditIds((prev) =>
              new Set(prev).add(activeModalEdit.editId)
            );
          }
          setSelectedEditId(null);
        }}
      />
    </div>
  );
}
