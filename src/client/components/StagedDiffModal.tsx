import { useEffect } from "react";
import { AlertTriangle, Check, GitCompare, X } from "lucide-react";
import { TEST_IDS, type ProposedEditRecord } from "../../shared/contracts";
import { computeLineDiff, hashContent } from "../yjs/staged-diff";

interface StagedDiffModalProps {
  edit: ProposedEditRecord | null;
  currentContent: string;
  onAccept: (editId: string, force: boolean) => void;
  onReject: (editId: string) => void;
  onClose?: () => void;
}

export function StagedDiffModal({
  edit,
  currentContent,
  onAccept,
  onReject,
  onClose,
}: StagedDiffModalProps) {
  useEffect(() => {
    if (!edit || edit.status !== "pending") return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (onClose) {
          onClose();
        } else {
          onReject(edit.editId);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [edit, onClose, onReject]);

  if (!edit || edit.status !== "pending") return null;

  const hasConflict = hashContent(currentContent) !== edit.baseSnapshotHash;
  const { left: leftLines, right: rightLines } = computeLineDiff(
    currentContent,
    edit.proposedContent
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="staged-diff-modal-title"
        data-testid={TEST_IDS.stagedDiffModal}
        className="w-full max-w-3xl max-h-[85vh] rounded-xl bg-neutral-900 border border-neutral-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitCompare className="h-4 w-4 text-amber-400" />
            <div>
              <h2
                id="staged-diff-modal-title"
                className="text-sm font-semibold text-neutral-100"
              >
                Staged AI Diff: <span className="font-mono">{edit.path}</span>
              </h2>
              <p
                data-testid={TEST_IDS.stagedDiffSummary}
                className="text-xs text-neutral-400"
              >
                {edit.summary}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close staged diff modal"
            onClick={() => (onClose ? onClose() : onReject(edit.editId))}
            className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasConflict && (
          <div
            data-testid={TEST_IDS.stagedDiffConflictWarning}
            className="px-5 py-2.5 bg-amber-500/15 border-b border-amber-500/30 flex items-center gap-2 text-xs text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              This file was modified after the AI generated this proposal.
              Accepting will force-apply the proposed content in a single
              Yjs transaction.
            </span>
          </div>
        )}

        <div className="flex-1 overflow-auto grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-neutral-800 font-mono text-xs bg-neutral-950">
          <div className="p-3 overflow-auto">
            <div className="text-[11px] font-sans font-semibold text-neutral-400 mb-2">
              Current Workspace
            </div>
            {leftLines.map((line, idx) => (
              <div
                key={`old-${idx}`}
                className={`px-2 py-0.5 whitespace-pre-wrap ${
                  line.type === "removed"
                    ? "bg-rose-500/15 text-rose-200"
                    : "text-neutral-400"
                }`}
              >
                <span className="inline-block w-7 text-neutral-600 select-none">
                  {line.oldLineNumber ?? idx + 1}
                </span>
                {line.text}
              </div>
            ))}
          </div>

          <div className="p-3 overflow-auto">
            <div className="text-[11px] font-sans font-semibold text-emerald-400 mb-2">
              Proposed Content
            </div>
            {rightLines.map((line, idx) => (
              <div
                key={`new-${idx}`}
                className={`px-2 py-0.5 whitespace-pre-wrap ${
                  line.type === "added"
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "text-neutral-300"
                }`}
              >
                <span className="inline-block w-7 text-neutral-600 select-none">
                  {line.newLineNumber ?? idx + 1}
                </span>
                {line.text}
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-neutral-800 bg-neutral-900 flex items-center justify-end gap-2.5">
          <button
            type="button"
            data-testid={TEST_IDS.stagedDiffRejectBtn}
            onClick={() => onReject(edit.editId)}
            className="px-3.5 py-1.5 rounded-md border border-neutral-700 text-neutral-300 hover:bg-neutral-800 text-xs cursor-pointer"
          >
            Reject
          </button>
          <button
            type="button"
            data-testid={TEST_IDS.stagedDiffAcceptBtn}
            onClick={() => onAccept(edit.editId, hasConflict)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-xs cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            {hasConflict ? "Force Accept" : "Accept & Apply"}
          </button>
        </div>
      </div>
    </div>
  );
}
