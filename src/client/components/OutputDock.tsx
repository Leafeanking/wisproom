import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Terminal, Trash2 } from "lucide-react";
import {
  TEST_IDS,
  type ExecutionLogEntry,
  type RuntimeTemplate,
} from "../../shared/contracts";
import { validateSandboxMessage } from "../runtimes/sandbox-protocol";
import type { EditorDiagnosticItem } from "./CollaborativeEditor";

interface OutputDockProps {
  template: RuntimeTemplate;
  logs: ExecutionLogEntry[];
  diagnostics: EditorDiagnosticItem[];
  previewPayload: { runId: string; code: string; css: string } | null;
  previewCompileError?: string | null;
  isRunning?: boolean;
  onPreviewConsole: (type: "stdout" | "stderr", text: string) => void;
}

export function OutputDock({
  template,
  logs,
  diagnostics,
  previewPayload,
  previewCompileError = null,
  isRunning = false,
  onPreviewConsole,
}: OutputDockProps) {
  const [activeTab, setActiveTab] = useState<"console" | "diagnostics" | "preview">(
    template === "react-preview" ? "preview" : "console"
  );
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [iframeReady, setIframeReady] = useState(false);
  const [clearedAtLogId, setClearedAtLogId] = useState<string | null>(null);
  const [previewRuntimeError, setPreviewRuntimeError] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (template === "react-preview") {
      setActiveTab("preview");
    }
  }, [template]);

  useEffect(() => {
    setPreviewRuntimeError(null);
  }, [previewPayload?.runId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      const msg = validateSandboxMessage(
        {
          origin: event.origin,
          source: event.source,
          data: event.data,
        },
        iframeWin
      );
      if (!msg) return;

      if (msg.type === "ready" && msg.runId === "preview-init") {
        setIframeReady(true);
      } else if (msg.type === "result") {
        setPreviewRuntimeError(null);
      } else if (msg.type === "stdout" && msg.payload) {
        onPreviewConsole("stdout", msg.payload);
      } else if ((msg.type === "stderr" || msg.type === "error") && msg.payload) {
        if (msg.type === "error") {
          setPreviewRuntimeError(msg.payload);
        }
        onPreviewConsole("stderr", msg.payload);
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onPreviewConsole]);

  useEffect(() => {
    if (!iframeReady || !previewPayload || !iframeRef.current?.contentWindow) {
      return;
    }
    iframeRef.current.contentWindow.postMessage(
      {
        type: "render",
        runId: previewPayload.runId,
        code: previewPayload.code,
        css: previewPayload.css,
      },
      "*"
    );
  }, [iframeReady, previewPayload]);

  const latest = logs.length > 0 ? logs[logs.length - 1] : null;
  const visibleLatest =
    latest && clearedAtLogId !== latest.id && clearedAtLogId !== "__empty__"
      ? latest
      : null;

  useEffect(() => {
    if (latest && clearedAtLogId === "__empty__") {
      setClearedAtLogId(null);
    }
  }, [latest, clearedAtLogId]);

  const effectivePreviewError = previewCompileError ?? previewRuntimeError;

  return (
    <section className="h-full bg-neutral-950 border-t border-neutral-800 flex flex-col">
      <div className="px-3 py-1.5 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/50">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("console")}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              activeTab === "console"
                ? "bg-neutral-800 text-neutral-100"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" />
              Output
              {visibleLatest && visibleLatest.exitCode !== 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("diagnostics")}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              activeTab === "diagnostics"
                ? "bg-neutral-800 text-neutral-100"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              Diagnostics ({diagnostics.length})
            </span>
          </button>
          {template === "react-preview" && (
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                activeTab === "preview"
                  ? "bg-neutral-800 text-neutral-100"
                  : "text-neutral-400 hover:text-neutral-200"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                Live Preview
                {effectivePreviewError && (
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                )}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {visibleLatest && (
            <span className="text-[11px] font-mono text-neutral-400">
              exit {visibleLatest.exitCode} · {visibleLatest.durationMs}ms
            </span>
          )}
          <button
            type="button"
            data-testid={TEST_IDS.clearOutputBtn}
            onClick={() => setClearedAtLogId(latest?.id ?? "__empty__")}
            disabled={!visibleLatest}
            title="Clear output"
            aria-label="Clear output"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 disabled:opacity-35 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto relative">
        <div
          data-testid={TEST_IDS.executionOutputConsole}
          className={`p-3 font-mono text-xs space-y-3 ${
            activeTab === "console" ? "block" : "hidden"
          }`}
        >
          {!visibleLatest && (
            <p className="text-neutral-500">
              {isRunning
                ? `Executing ${template} runtime…`
                : "Click Run (or Ctrl+Enter) to execute code in an isolated client-side runtime."}
            </p>
          )}

          {visibleLatest && (
            <>
              {visibleLatest.stdout.length > 0 && (
                <pre className="whitespace-pre-wrap text-neutral-100">
                  {visibleLatest.stdout}
                </pre>
              )}
              {visibleLatest.stderr.length > 0 && (
                <pre className="whitespace-pre-wrap text-rose-400">
                  {visibleLatest.stderr}
                </pre>
              )}
              {visibleLatest.pgTable && (
                <div className="space-y-1.5">
                  {visibleLatest.pgTable.columns.length > 0 ? (
                    <div className="overflow-x-auto border border-neutral-800 rounded-md">
                      <table
                        data-testid={TEST_IDS.sqlResultTable}
                        className="w-full text-left border-collapse text-xs"
                      >
                        <thead className="bg-neutral-900 text-neutral-300">
                          <tr>
                            {visibleLatest.pgTable.columns.map((col) => (
                              <th
                                key={col}
                                className="px-3 py-1.5 border-b border-neutral-800 font-semibold"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {visibleLatest.pgTable.rows.map((row, rowIdx) => (
                            <tr
                              key={rowIdx}
                              className="border-b border-neutral-900/80 last:border-b-0"
                            >
                              {row.map((cell, cellIdx) => (
                                <td
                                  key={cellIdx}
                                  className="px-3 py-1.5 text-neutral-200"
                                >
                                  {cell === null ? "NULL" : String(cell)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div
                      data-testid={TEST_IDS.sqlResultTable}
                      className="text-neutral-400"
                    >
                      Statement executed cleanly.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div
          data-testid={TEST_IDS.diagnosticsPanel}
          className={`p-3 text-xs space-y-1.5 ${
            activeTab === "diagnostics" ? "block" : "hidden"
          }`}
        >
          {diagnostics.length === 0 ? (
            <p className="text-neutral-500">No lint diagnostics.</p>
          ) : (
            diagnostics.map((d, idx) => (
              <div
                key={`${d.filePath}-${d.line}-${idx}`}
                className="flex items-start gap-2 font-mono text-amber-300"
              >
                <span className="text-neutral-500">
                  {d.filePath}:{d.line}:{d.column}
                </span>
                <span>{d.code ? `[${d.code}] ` : ""}{d.message}</span>
              </div>
            ))
          )}
        </div>

        {template === "react-preview" && (
          <div
            className={`relative h-full w-full ${
              activeTab === "preview" ? "block" : "hidden"
            }`}
          >
            <iframe
              ref={iframeRef}
              data-testid={TEST_IDS.previewIframe}
              sandbox="allow-scripts"
              src="/sandbox/preview.html"
              title="React Live Preview Sandbox"
              className="w-full h-full border-0 bg-neutral-900"
            />
            {effectivePreviewError && (
              <div
                data-testid={TEST_IDS.previewErrorOverlay}
                role="alert"
                className="absolute inset-0 z-10 bg-neutral-950/95 p-4 overflow-auto border-t border-rose-500/40"
              >
                <div className="flex items-center gap-2 text-rose-400 font-semibold text-xs mb-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Preview Build / Runtime Error</span>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-xs text-rose-200 leading-relaxed">
                  {effectivePreviewError}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
