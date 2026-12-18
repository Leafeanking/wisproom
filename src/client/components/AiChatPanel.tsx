import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Bot, Radio, Send, Sparkles, Square, Wrench } from "lucide-react";
import ReactMarkdown from "react-markdown";
import {
  TEST_IDS,
  type AiMessageRecord,
  type AwarenessAiRelay,
  type AwarenessAiStream,
  type ProposedEditRecord,
} from "../../shared/contracts";

interface AiChatPanelProps {
  messages: AiMessageRecord[];
  activeStreams: AwarenessAiStream[];
  activeRelayHost: AwarenessAiRelay | null;
  hasLocalKey: boolean;
  isStreaming?: boolean;
  pendingEdits: ProposedEditRecord[];
  onSendPrompt: (prompt: string) => void;
  onStopStream?: () => void;
  onOpenByokModal: () => void;
  onOpenStagedEdit: (editId: string) => void;
}

export function AiChatPanel({
  messages,
  activeStreams,
  activeRelayHost,
  hasLocalKey,
  isStreaming = false,
  pendingEdits,
  onSendPrompt,
  onStopStream,
  onOpenByokModal,
  onOpenStagedEdit,
}: AiChatPanelProps) {
  const [prompt, setPrompt] = useState("");

  const canSend = hasLocalKey || Boolean(activeRelayHost?.relayEnabled);

  const submitPrompt = () => {
    const trimmed = prompt.trim();
    if (!trimmed || !canSend) return;
    onSendPrompt(trimmed);
    setPrompt("");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitPrompt();
  };

  const handlePromptKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitPrompt();
    }
  };

  return (
    <aside className="h-full bg-neutral-950 border-l border-neutral-800 flex flex-col">
      <div className="px-3 py-2 border-b border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold text-neutral-200">
            BYOK AI Assistant
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenByokModal}
          className="text-[11px] px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-300 hover:border-neutral-700 cursor-pointer"
        >
          {hasLocalKey ? "Key Active" : "Configure Key"}
        </button>
      </div>

      {activeRelayHost?.relayEnabled && (
        <div
          data-testid={TEST_IDS.aiRelayBanner}
          className="px-3 py-1.5 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between text-[11px] text-emerald-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <Radio className="h-3 w-3 animate-pulse" />
            Host tab relaying AI
          </span>
          <span className="font-mono">
            {activeRelayHost.remainingRequests} left
          </span>
        </div>
      )}

      {pendingEdits.length > 0 && (
        <div className="px-3 py-2 bg-amber-500/10 border-b border-amber-500/20 space-y-1">
          {pendingEdits.map((edit) => (
            <button
              key={edit.editId}
              type="button"
              onClick={() => onOpenStagedEdit(edit.editId)}
              className="w-full text-left text-[11px] text-amber-200 hover:text-white flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="truncate">
                Staged diff: <code className="font-mono">{edit.path}</code>
              </span>
              <span className="shrink-0 underline">Review</span>
            </button>
          ))}
        </div>
      )}

      <div
        data-testid={TEST_IDS.aiChatMessages}
        className="flex-1 overflow-y-auto p-3 space-y-3 text-xs"
      >
        {messages.length === 0 && activeStreams.length === 0 && (
          <div className="text-neutral-500 space-y-2 py-4">
            <p className="flex items-center gap-1.5 text-neutral-400">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              Scoped Workspace Agent
            </p>
            <p className="leading-relaxed">
              The assistant can read files, run code, and stage diffs for your
              review. API keys stay strictly in browser RAM.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === "user";
          const text = msg.prompt ?? msg.content ?? "";

          return (
            <div
              key={msg.id}
              className={`rounded-lg p-2.5 border ${
                isUser
                  ? "bg-sky-500/10 border-sky-500/20 text-neutral-100"
                  : "bg-neutral-900/80 border-neutral-800 text-neutral-200"
              }`}
            >
              <div className="flex items-center justify-between mb-1 text-[10px] uppercase tracking-wider text-neutral-400">
                <span>{isUser ? msg.authorName ?? "Participant" : "Assistant"}</span>
                <span>{msg.status}</span>
              </div>

              {isUser ? (
                <p className="whitespace-pre-wrap leading-relaxed">{text}</p>
              ) : (
                <div className="prose prose-invert prose-xs max-w-none leading-relaxed break-words">
                  <ReactMarkdown>{text}</ReactMarkdown>
                </div>
              )}

              {msg.toolTraces && msg.toolTraces.length > 0 && (
                <div className="mt-2 pt-2 border-t border-neutral-800/80 space-y-1">
                  {msg.toolTraces.map((trace) => (
                    <div
                      key={trace.id}
                      className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-400"
                    >
                      <Wrench className="h-3 w-3 text-sky-400 shrink-0" />
                      <span className="text-neutral-300">{trace.name}</span>
                      <span className="truncate">— {trace.resultSummary}</span>
                    </div>
                  ))}
                </div>
              )}

              {msg.errorMessage && (
                <p className="mt-1.5 text-[11px] text-rose-400 font-mono">
                  {msg.errorMessage}
                </p>
              )}
            </div>
          );
        })}

        {activeStreams.map((stream) => (
          <div
            key={stream.messageId}
            data-testid={TEST_IDS.aiStreamPreview}
            className="rounded-lg p-2.5 border bg-neutral-900/90 border-sky-500/30 text-neutral-200 space-y-1.5"
          >
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-sky-400">
              <span>Assistant streaming…</span>
              {stream.activeTool && (
                <span className="font-mono">tool: {stream.activeTool}</span>
              )}
            </div>
            {stream.isThinking && !stream.text ? (
              <span
                data-testid={TEST_IDS.aiThinkingIndicator}
                className="block italic text-neutral-400"
              >
                Thinking…
              </span>
            ) : (
              <div className="prose prose-invert prose-xs max-w-none leading-relaxed break-words">
                <ReactMarkdown>{stream.text || "..."}</ReactMarkdown>
              </div>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-neutral-800 bg-neutral-900/40 flex flex-col gap-2"
      >
        <textarea
          name="aiPrompt"
          aria-label="Ask AI assistant"
          data-testid={TEST_IDS.aiPromptInput}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handlePromptKeyDown}
          rows={2}
          placeholder={
            canSend
              ? "Ask AI to inspect files, run code, or propose a fix... (Enter to send)"
              : "Add your BYOK API key or wait for host relay..."
          }
          className="w-full resize-none rounded-md bg-neutral-900 border border-neutral-800 px-2.5 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-sky-500/60"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-neutral-500">
            {hasLocalKey
              ? "Direct RAM-vault fetch"
              : activeRelayHost?.relayEnabled
                ? "Queued via host tab relay"
                : "No key configured"}
          </span>
          <div className="flex items-center gap-1.5">
            {isStreaming && onStopStream && (
              <button
                type="button"
                data-testid={TEST_IDS.aiStopStreamBtn}
                onClick={onStopStream}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-200 font-semibold text-xs cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                Stop
              </button>
            )}
            <button
              type="submit"
              data-testid={TEST_IDS.aiSendBtn}
              disabled={!canSend || prompt.trim().length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-950 font-semibold text-xs cursor-pointer"
            >
              <Send className="h-3 w-3" />
              Send
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
