import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import { initVimMode, type VimAdapterInstance } from "monaco-vim";
import { MonacoBinding } from "y-monaco";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import {
  TEST_IDS,
  type AwarenessUser,
  type FileMeta,
  type RuntimeTemplate,
} from "../../shared/contracts";
import { registerPythonIntelProviders } from "../intel/jedi-provider";
import {
  ensureMonacoConfigured,
  getMonacoLanguageForPath,
} from "../intel/monaco-setup";
import type { EditorThemeId } from "../intel/monaco-themes";
import type { LocalInteractionReason } from "../yjs/follow-mode";

export interface EditorDiagnosticItem {
  filePath: string;
  line: number;
  column: number;
  code: string | null;
  message: string;
}

interface CollaborativeEditorProps {
  ydoc: Y.Doc;
  awareness: Awareness;
  files: FileMeta[];
  activeFileId: string | null;
  template: RuntimeTemplate;
  entrypointPath?: string;
  vimEnabled: boolean;
  editorTheme: EditorThemeId;
  scrollTargetLine: number | null;
  onLocalInteraction: (reason: LocalInteractionReason) => void;
  onScrollLineChange: (line: number) => void;
  onDiagnosticsChange: (items: EditorDiagnosticItem[]) => void;
  onRunShortcut?: () => void;
}

interface BoundModelEntry {
  model: monaco.editor.ITextModel;
  binding: MonacoBinding;
  path: string;
  language: string;
}

interface RuffDiagnosticRaw {
  code: string | null;
  message: string;
  start_location: { row: number; column: number };
  end_location: { row: number; column: number };
}

export function CollaborativeEditor({
  ydoc,
  awareness,
  files,
  activeFileId,
  template,
  entrypointPath,
  vimEnabled,
  editorTheme,
  scrollTargetLine,
  onLocalInteraction,
  onScrollLineChange,
  onDiagnosticsChange,
  onRunShortcut,
}: CollaborativeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const vimStatusRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const vimAdapterRef = useRef<VimAdapterInstance | null>(null);
  const boundModelsRef = useRef<Map<string, BoundModelEntry>>(new Map());
  const ruffWorkerRef = useRef<Worker | null>(null);
  const ruffReqIdRef = useRef(0);
  const programmaticScrollRef = useRef(false);
  const editorThemeRef = useRef(editorTheme);
  editorThemeRef.current = editorTheme;
  const onLocalInteractionRef = useRef(onLocalInteraction);
  const onScrollLineChangeRef = useRef(onScrollLineChange);
  const onDiagnosticsChangeRef = useRef(onDiagnosticsChange);
  const onRunShortcutRef = useRef(onRunShortcut);

  onLocalInteractionRef.current = onLocalInteraction;
  onScrollLineChangeRef.current = onScrollLineChange;
  onDiagnosticsChangeRef.current = onDiagnosticsChange;
  onRunShortcutRef.current = onRunShortcut;

  const emitUnifiedDiagnostics = () => {
    const collected: EditorDiagnosticItem[] = [];
    for (const entry of boundModelsRef.current.values()) {
      if (entry.model.isDisposed()) continue;
      const markers = monaco.editor.getModelMarkers({
        resource: entry.model.uri,
      });
      for (const m of markers) {
        if (m.severity < monaco.MarkerSeverity.Warning) continue;
        collected.push({
          filePath: entry.path,
          line: m.startLineNumber,
          column: m.startColumn,
          code:
            typeof m.code === "object" && m.code !== null
              ? String(m.code.value)
              : m.code !== undefined
                ? String(m.code)
                : null,
          message: m.message,
        });
      }
    }
    onDiagnosticsChangeRef.current(collected);
  };

  useEffect(() => {
    ensureMonacoConfigured();
    registerPythonIntelProviders(monaco);

    const container = containerRef.current;
    if (!container) return;

    const editor = monaco.editor.create(container, {
      theme: editorThemeRef.current,
      automaticLayout: false,
      minimap: { enabled: false },
      fontSize: 13,
      lineNumbers: "on",
      scrollBeyondLastLine: false,
      wordWrap: "on",
      tabSize: 2,
      autoClosingBrackets: "never",
      autoClosingQuotes: "never",
      autoSurround: "never",
      acceptSuggestionOnEnter: "off",
      acceptSuggestionOnCommitCharacter: false,
      quickSuggestions: {
        other: "inline",
        comments: "off",
        strings: "off",
      },
      quickSuggestionsDelay: 50,
      inlineSuggest: {
        enabled: true,
        mode: "prefix",
        showToolbar: "never",
      },
      suggestOnTriggerCharacters: false,
      wordBasedSuggestions: "matchingDocuments",
    });
    editorRef.current = editor;

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunShortcutRef.current?.();
    });

    const markerSub = monaco.editor.onDidChangeMarkers(() => {
      emitUnifiedDiagnostics();
    });

    const resizeObserver = new ResizeObserver(() => {
      editor.layout();
    });
    resizeObserver.observe(container);

    const focusSub = editor.onDidFocusEditorWidget(() => {
      onLocalInteractionRef.current("editor-focus");
    });

    const scrollSub = editor.onDidScrollChange((e) => {
      if (programmaticScrollRef.current) return;
      const visible = editor.getVisibleRanges();
      const topLine = visible[0]?.startLineNumber ?? 1;
      onScrollLineChangeRef.current(topLine);
      if (e.scrollTopChanged) {
        onLocalInteractionRef.current("manual-scroll");
      }
    });

    const ruffWorker = new Worker(
      new URL("../intel/ruff-worker.ts", import.meta.url),
      { type: "module" }
    );
    ruffWorkerRef.current = ruffWorker;

    ruffWorker.addEventListener(
      "message",
      (
        ev: MessageEvent<{
          requestId: number;
          fileId: string;
          diagnostics: RuffDiagnosticRaw[];
        }>
      ) => {
        const data = ev.data;
        if (!data) return;
        const entry = boundModelsRef.current.get(data.fileId);
        if (!entry || entry.model.isDisposed()) return;

        const markers: monaco.editor.IMarkerData[] = data.diagnostics.map(
          (d) => ({
            severity: monaco.MarkerSeverity.Warning,
            startLineNumber: Math.max(1, d.start_location.row),
            startColumn: Math.max(1, d.start_location.column),
            endLineNumber: Math.max(1, d.end_location.row),
            endColumn: Math.max(1, d.end_location.column),
            code: d.code ?? undefined,
            message: d.message,
            source: "ruff",
          })
        );
        monaco.editor.setModelMarkers(entry.model, "ruff", markers);
        emitUnifiedDiagnostics();
      }
    );

    return () => {
      markerSub.dispose();
      focusSub.dispose();
      scrollSub.dispose();
      resizeObserver.disconnect();
      ruffWorker.terminate();
      ruffWorkerRef.current = null;

      if (vimAdapterRef.current) {
        vimAdapterRef.current.dispose();
        vimAdapterRef.current = null;
      }

      for (const entry of boundModelsRef.current.values()) {
        entry.binding.destroy();
        entry.model.dispose();
      }
      boundModelsRef.current.clear();

      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  // Apply Monaco editor color scheme live without recreating the editor
  useEffect(() => {
    if (!editorRef.current) return;
    monaco.editor.setTheme(editorTheme);
  }, [editorTheme]);

  // Synchronize fileId-keyed Y.Text models & MonacoBinding
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    const currentIds = new Set(files.map((f) => f.id));

    for (const [fileId, entry] of boundModelsRef.current.entries()) {
      if (!currentIds.has(fileId)) {
        entry.binding.destroy();
        entry.model.dispose();
        boundModelsRef.current.delete(fileId);
      }
    }

    for (const file of files) {
      const lang = getMonacoLanguageForPath(file.path, file.language);
      const existing = boundModelsRef.current.get(file.id);

      if (existing) {
        if (existing.language !== lang) {
          monaco.editor.setModelLanguage(existing.model, lang);
          existing.language = lang;
        }
        existing.path = file.path;
        continue;
      }

      const uri = monaco.Uri.parse(`file:///workspace/${file.path}`);
      const oldAtUri = monaco.editor.getModel(uri);
      if (oldAtUri) {
        oldAtUri.dispose();
      }

      const yText = ydoc.getText(file.id);
      const model = monaco.editor.createModel(yText.toString(), lang, uri);
      const binding = new MonacoBinding(
        yText,
        model,
        new Set([editor]),
        awareness
      );

      boundModelsRef.current.set(file.id, {
        model,
        binding,
        path: file.path,
        language: lang,
      });
    }
  }, [ydoc, awareness, files]);

  // Switch active model & run Ruff diagnostics when active Python file changes
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !activeFileId) return;

    const entry = boundModelsRef.current.get(activeFileId);
    if (!entry) return;

    if (editor.getModel() !== entry.model) {
      editor.setModel(entry.model);
      (
        entry.binding as unknown as { _rerenderDecorations?: () => void }
      )._rerenderDecorations?.();
    }

    const triggerRuff = () => {
      if (entry.language !== "python") {
        monaco.editor.setModelMarkers(entry.model, "ruff", []);
        emitUnifiedDiagnostics();
        return;
      }
      ruffReqIdRef.current += 1;
      ruffWorkerRef.current?.postMessage({
        requestId: ruffReqIdRef.current,
        fileId: activeFileId,
        code: entry.model.getValue(),
      });
    };

    triggerRuff();
    const changeSub = entry.model.onDidChangeContent(() => {
      triggerRuff();
    });

    return () => {
      changeSub.dispose();
    };
  }, [activeFileId, files]);

  // Render per-peer remote cursor & selection highlight CSS via textContent (CSP-safe)
  useEffect(() => {
    const styleEl = document.createElement("style");
    styleEl.setAttribute("data-yjs-cursors", "true");
    document.head.appendChild(styleEl);

    const hexColorRegex = /^#[0-9a-fA-F]{6}$/;

    const updateCursorStyles = () => {
      const rules: string[] = [];
      for (const [clientId, rawState] of awareness.getStates().entries()) {
        if (!Number.isSafeInteger(clientId) || clientId === ydoc.clientID) {
          continue;
        }
        const user = (rawState as { user?: AwarenessUser } | undefined)?.user;
        const safeColor =
          user?.color && hexColorRegex.test(user.color)
            ? user.color
            : "#38bdf8";
        const sanitizedName = (user?.name ?? "Peer")
          .replace(/[\u0000-\u001f\u007f\\]/g, "")
          .trim()
          .slice(0, 24);
        const safeName = sanitizedName.length > 0 ? sanitizedName : "Peer";

        rules.push(
          `.yRemoteSelection-${clientId} { background-color: ${safeColor}45; }`,
          `.yRemoteSelectionHead-${clientId} { border-color: ${safeColor}; }`,
          `.yRemoteSelectionHead-${clientId}::after { content: ${JSON.stringify(safeName)}; background-color: ${safeColor}; }`
        );
      }
      styleEl.textContent = rules.join("\n");
    };

    awareness.on("change", updateCursorStyles);
    updateCursorStyles();

    return () => {
      awareness.off("change", updateCursorStyles);
      styleEl.remove();
    };
  }, [awareness, ydoc]);

  // Vim mode toggle
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    if (vimEnabled) {
      if (!vimAdapterRef.current) {
        vimAdapterRef.current = initVimMode(editor, vimStatusRef.current);
      }
    } else if (vimAdapterRef.current) {
      vimAdapterRef.current.dispose();
      vimAdapterRef.current = null;
      if (vimStatusRef.current) {
        vimStatusRef.current.textContent = "";
      }
    }
  }, [vimEnabled]);

  // Follow Mode programmatic scroll
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || scrollTargetLine === null) return;
    programmaticScrollRef.current = true;
    editor.revealLineNearTop(Math.max(1, scrollTargetLine));
    const t = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 50);
    return () => clearTimeout(t);
  }, [scrollTargetLine]);

  const activeFile = files.find((f) => f.id === activeFileId) ?? null;
  const entrypointLabel =
    template === "postgres"
      ? "Run: schema.sql → query.sql"
      : entrypointPath
        ? `Entrypoint: ${entrypointPath}`
        : null;

  return (
    <div
      className="h-full w-full flex flex-col bg-neutral-950"
      onKeyDown={(e) => {
        if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          onRunShortcutRef.current?.();
        }
      }}
    >
      <div className="h-8 shrink-0 px-3 border-b border-neutral-800 bg-neutral-900/50 flex items-center justify-between gap-2 text-xs">
        <span
          data-testid={TEST_IDS.activeFileHeader}
          className="font-mono text-neutral-200 truncate"
        >
          {activeFile ? activeFile.path : "No file selected"}
        </span>
        {entrypointLabel && (
          <span
            data-testid={TEST_IDS.entrypointIndicator}
            className="text-[11px] font-mono text-neutral-400 shrink-0"
          >
            {entrypointLabel}
          </span>
        )}
      </div>
      <div
        ref={containerRef}
        data-testid={TEST_IDS.monacoEditorContainer}
        onClick={() => editorRef.current?.focus()}
        className="flex-1 min-h-[200px] w-full"
      />
      <div
        ref={vimStatusRef}
        className={`px-3 text-[11px] font-mono bg-neutral-900 border-t border-neutral-800 text-neutral-400 ${
          vimEnabled ? "py-1" : "h-0 overflow-hidden"
        }`}
      />
    </div>
  );
}
