import { useRef, useState, type KeyboardEvent } from "react";
import { Check, FileCode, FilePlus, Pencil, Trash2, X } from "lucide-react";
import {
  TEST_IDS,
  type AwarenessUser,
  type FileMeta,
} from "../../shared/contracts";
import { validateWorkspaceFilePath } from "../yjs/doc-store";

interface FileTreeProps {
  files: FileMeta[];
  activeFileId: string | null;
  presenceByFile: Map<string, AwarenessUser[]>;
  onSelectFile: (fileId: string) => void;
  onCreateFile: (path: string) => void;
  onRenameFile: (fileId: string, newPath: string) => void;
  onDeleteFile: (fileId: string) => void;
}

export function FileTree({
  files,
  activeFileId,
  presenceByFile,
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
}: FileTreeProps) {
  const [creating, setCreating] = useState(false);
  const [newPathInput, setNewPathInput] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const skipNextBlurRef = useRef(false);

  const cancelCreate = () => {
    setCreating(false);
    setNewPathInput("");
    setValidationError(null);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameValue("");
    setValidationError(null);
  };

  const submitNewFile = (fromBlur = false) => {
    if (fromBlur && skipNextBlurRef.current) {
      skipNextBlurRef.current = false;
      return;
    }
    const trimmed = newPathInput.trim();
    if (!trimmed) {
      cancelCreate();
      return;
    }
    const validation = validateWorkspaceFilePath(files, trimmed);
    if (!validation.ok) {
      if (fromBlur) {
        cancelCreate();
      } else {
        setValidationError(validation.error);
      }
      return;
    }
    onCreateFile(validation.normalizedPath);
    cancelCreate();
  };

  const submitRename = (fileId: string, fromBlur = false) => {
    if (fromBlur && skipNextBlurRef.current) {
      skipNextBlurRef.current = false;
      return;
    }
    const trimmed = renameValue.trim();
    if (!trimmed) {
      cancelRename();
      return;
    }
    const validation = validateWorkspaceFilePath(files, trimmed, fileId);
    if (!validation.ok) {
      if (fromBlur) {
        cancelRename();
      } else {
        setValidationError(validation.error);
      }
      return;
    }
    const current = files.find((f) => f.id === fileId);
    if (current && current.path !== validation.normalizedPath) {
      onRenameFile(fileId, validation.normalizedPath);
    }
    cancelRename();
  };

  const handleCreateKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitNewFile(false);
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipNextBlurRef.current = true;
      cancelCreate();
    }
  };

  const handleRenameKey = (
    e: KeyboardEvent<HTMLInputElement>,
    fileId: string
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitRename(fileId, false);
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipNextBlurRef.current = true;
      cancelRename();
    }
  };

  return (
    <aside
      data-testid={TEST_IDS.fileTree}
      className="h-full bg-neutral-950 border-r border-neutral-800 flex flex-col select-none"
    >
      <div className="px-3 py-2 border-b border-neutral-800 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
          Workspace Files
        </span>
        <button
          type="button"
          data-testid={TEST_IDS.newFileBtn}
          onClick={() => {
            setCreating(true);
            setNewPathInput("");
            setRenamingId(null);
            setConfirmDeleteId(null);
            setValidationError(null);
          }}
          title="New File"
          aria-label="New File"
          className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-100 cursor-pointer"
        >
          <FilePlus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-1.5 px-1.5 space-y-0.5">
        {creating && (
          <div className="px-1.5 py-1">
            <input
              type="text"
              name="newFilePath"
              aria-label="New file path"
              autoFocus
              value={newPathInput}
              onChange={(e) => {
                setNewPathInput(e.target.value);
                if (validationError) setValidationError(null);
              }}
              onKeyDown={handleCreateKey}
              onBlur={() => submitNewFile(true)}
              placeholder="e.g. helpers.py"
              className="w-full px-2 py-1 text-xs rounded bg-neutral-900 border border-sky-500/60 text-neutral-100 focus:outline-none"
            />
            {validationError && (
              <p
                data-testid={TEST_IDS.fileValidationError}
                role="alert"
                className="px-1 pt-1 text-[11px] text-rose-400"
              >
                {validationError}
              </p>
            )}
          </div>
        )}

        {files.map((file) => {
          const isActive = file.id === activeFileId;
          const viewers = presenceByFile.get(file.id) ?? [];
          const isConfirmingDelete = confirmDeleteId === file.id;

          if (renamingId === file.id) {
            return (
              <div key={file.id} className="px-1.5 py-1">
                <input
                  type="text"
                  name="renameFilePath"
                  aria-label="Rename file path"
                  data-testid={TEST_IDS.renameFileInput}
                  autoFocus
                  value={renameValue}
                  onChange={(e) => {
                    setRenameValue(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  onKeyDown={(e) => handleRenameKey(e, file.id)}
                  onBlur={() => submitRename(file.id, true)}
                  className="w-full px-2 py-1 text-xs rounded bg-neutral-900 border border-sky-500/60 text-neutral-100 focus:outline-none"
                />
                {validationError && (
                  <p
                    data-testid={TEST_IDS.fileValidationError}
                    role="alert"
                    className="px-1 pt-1 text-[11px] text-rose-400"
                  >
                    {validationError}
                  </p>
                )}
              </div>
            );
          }

          return (
            <div
              key={file.id}
              className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-xs transition-colors ${
                isActive
                  ? "bg-sky-500/15 text-sky-300 border border-sky-500/25"
                  : "text-neutral-300 hover:bg-neutral-900 border border-transparent"
              }`}
            >
              <button
                type="button"
                data-testid={TEST_IDS.fileItem(file.path)}
                onClick={() => {
                  setConfirmDeleteId(null);
                  onSelectFile(file.id);
                }}
                className="flex-1 flex items-center gap-2 text-left truncate cursor-pointer"
              >
                <FileCode className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                <span className="truncate font-mono text-[12px]">
                  {file.path}
                </span>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {viewers.map((viewer) => (
                  <span
                    key={viewer.clientId}
                    data-testid={TEST_IDS.filePresenceDot}
                    title={viewer.name}
                    className="h-2 w-2 rounded-full ring-1 ring-neutral-950"
                    style={{ backgroundColor: viewer.color }}
                  />
                ))}
                {isConfirmingDelete && files.length > 1 ? (
                  <>
                    <button
                      type="button"
                      data-testid={TEST_IDS.confirmDeleteFileBtn}
                      aria-label={`Confirm delete ${file.path}`}
                      title="Confirm delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFile(file.id);
                        setConfirmDeleteId(null);
                      }}
                      className="p-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 cursor-pointer"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      data-testid={TEST_IDS.cancelDeleteFileBtn}
                      aria-label="Cancel delete"
                      title="Cancel delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(null);
                      }}
                      className="p-0.5 rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-100 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      title="Rename file"
                      aria-label={`Rename ${file.path}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCreating(false);
                        setConfirmDeleteId(null);
                        setValidationError(null);
                        setRenamingId(file.id);
                        setRenameValue(file.path);
                      }}
                      className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 p-0.5 rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-100 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    {files.length > 1 && (
                      <button
                        type="button"
                        title="Delete file"
                        aria-label={`Delete ${file.path}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(file.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 p-0.5 rounded hover:bg-neutral-800 text-neutral-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
