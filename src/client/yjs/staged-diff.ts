import type * as Y from "yjs";
import type { FileMeta, ProposedEditRecord } from "../../shared/contracts";

export function hashContent(text: string): string {
  // Dual FNV-1a 32-bit hashes for fast, deterministic synchronous snapshot checks
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

export function stageProposedEdit(
  ydoc: Y.Doc,
  params: {
    fileId: string;
    proposedContent: string;
    summary: string;
    authorMessageId?: string;
  }
): ProposedEditRecord {
  const filesMeta = ydoc.getMap<FileMeta>("filesMeta");
  const proposedEdits = ydoc.getMap<ProposedEditRecord>("proposedEdits");
  const currentContent = ydoc.getText(params.fileId).toString();
  const meta = filesMeta.get(params.fileId);

  const record: ProposedEditRecord = {
    editId: crypto.randomUUID(),
    fileId: params.fileId,
    path: meta?.path ?? params.fileId,
    baseSnapshotHash: hashContent(currentContent),
    proposedContent: params.proposedContent,
    summary: params.summary,
    status: "pending",
    authorMessageId: params.authorMessageId,
    createdAt: Date.now(),
  };

  ydoc.transact(() => {
    proposedEdits.set(record.editId, record);
  });

  return record;
}

export function acceptProposedEdit(
  ydoc: Y.Doc,
  editId: string,
  options?: { force?: boolean }
):
  | { ok: true }
  | { ok: false; reason: "conflict" | "not_found"; currentContent?: string } {
  const proposedEdits = ydoc.getMap<ProposedEditRecord>("proposedEdits");
  const record = proposedEdits.get(editId);
  if (!record) {
    return { ok: false, reason: "not_found" };
  }

  const yText = ydoc.getText(record.fileId);
  const currentContent = yText.toString();
  const currentHash = hashContent(currentContent);

  if (currentHash !== record.baseSnapshotHash && !options?.force) {
    return { ok: false, reason: "conflict", currentContent };
  }

  const target = record.proposedContent;
  const maxPrefix = Math.min(currentContent.length, target.length);
  let prefix = 0;
  while (
    prefix < maxPrefix &&
    currentContent.charCodeAt(prefix) === target.charCodeAt(prefix)
  ) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = Math.min(
    currentContent.length - prefix,
    target.length - prefix
  );
  while (
    suffix < maxSuffix &&
    currentContent.charCodeAt(currentContent.length - 1 - suffix) ===
      target.charCodeAt(target.length - 1 - suffix)
  ) {
    suffix += 1;
  }

  const deleteCount = currentContent.length - prefix - suffix;
  const insertText = target.slice(prefix, target.length - suffix);

  ydoc.transact(() => {
    if (deleteCount > 0) {
      yText.delete(prefix, deleteCount);
    }
    if (insertText.length > 0) {
      yText.insert(prefix, insertText);
    }
    proposedEdits.set(editId, {
      ...record,
      status: "accepted",
    });
  });

  return { ok: true };
}

export interface DiffLine {
  type: "unchanged" | "removed" | "added";
  text: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

function splitDiffLines(content: string): string[] {
  if (content.length === 0) return [];
  return content.split("\n");
}

export function computeLineDiff(
  oldContent: string,
  newContent: string
): { left: DiffLine[]; right: DiffLine[] } {
  const oldLines = splitDiffLines(oldContent);
  const newLines = splitDiffLines(newContent);

  let prefix = 0;
  const maxPrefix = Math.min(oldLines.length, newLines.length);
  while (prefix < maxPrefix && oldLines[prefix] === newLines[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = Math.min(
    oldLines.length - prefix,
    newLines.length - prefix
  );
  while (
    suffix < maxSuffix &&
    oldLines[oldLines.length - 1 - suffix] ===
      newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const left: DiffLine[] = [];
  const right: DiffLine[] = [];

  for (let i = 0; i < prefix; i += 1) {
    left.push({
      type: "unchanged",
      text: oldLines[i],
      oldLineNumber: i + 1,
      newLineNumber: i + 1,
    });
    right.push({
      type: "unchanged",
      text: newLines[i],
      oldLineNumber: i + 1,
      newLineNumber: i + 1,
    });
  }

  const oldMid = oldLines.slice(prefix, oldLines.length - suffix);
  const newMid = newLines.slice(prefix, newLines.length - suffix);
  const m = oldMid.length;
  const n = newMid.length;

  if (m * n > 250_000) {
    for (let i = 0; i < m; i += 1) {
      left.push({
        type: "removed",
        text: oldMid[i],
        oldLineNumber: prefix + i + 1,
      });
    }
    for (let j = 0; j < n; j += 1) {
      right.push({
        type: "added",
        text: newMid[j],
        newLineNumber: prefix + j + 1,
      });
    }
  } else if (m > 0 || n > 0) {
    const stride = n + 1;
    const dp = new Int32Array((m + 1) * stride);
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (oldMid[i] === newMid[j]) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * stride + j];
          const over = dp[i * stride + (j + 1)];
          dp[i * stride + j] = down >= over ? down : over;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (oldMid[i] === newMid[j]) {
        const oldNum = prefix + i + 1;
        const newNum = prefix + j + 1;
        left.push({
          type: "unchanged",
          text: oldMid[i],
          oldLineNumber: oldNum,
          newLineNumber: newNum,
        });
        right.push({
          type: "unchanged",
          text: newMid[j],
          oldLineNumber: oldNum,
          newLineNumber: newNum,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        left.push({
          type: "removed",
          text: oldMid[i],
          oldLineNumber: prefix + i + 1,
        });
        i += 1;
      } else {
        right.push({
          type: "added",
          text: newMid[j],
          newLineNumber: prefix + j + 1,
        });
        j += 1;
      }
    }

    while (i < m) {
      left.push({
        type: "removed",
        text: oldMid[i],
        oldLineNumber: prefix + i + 1,
      });
      i += 1;
    }
    while (j < n) {
      right.push({
        type: "added",
        text: newMid[j],
        newLineNumber: prefix + j + 1,
      });
      j += 1;
    }
  }

  for (let s = 0; s < suffix; s += 1) {
    const oldIdx = oldLines.length - suffix + s;
    const newIdx = newLines.length - suffix + s;
    left.push({
      type: "unchanged",
      text: oldLines[oldIdx],
      oldLineNumber: oldIdx + 1,
      newLineNumber: newIdx + 1,
    });
    right.push({
      type: "unchanged",
      text: newLines[newIdx],
      oldLineNumber: oldIdx + 1,
      newLineNumber: newIdx + 1,
    });
  }

  return { left, right };
}

export function rejectProposedEdit(ydoc: Y.Doc, editId: string): void {
  const proposedEdits = ydoc.getMap<ProposedEditRecord>("proposedEdits");
  const record = proposedEdits.get(editId);
  if (!record) return;

  ydoc.transact(() => {
    proposedEdits.set(editId, {
      ...record,
      status: "rejected",
    });
  });
}
