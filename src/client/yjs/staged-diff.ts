import type * as Y from "yjs";
import {
  NotImplementedError,
  type ProposedEditRecord,
} from "../../shared/contracts";

export function hashContent(_text: string): string {
  throw new NotImplementedError("hashContent");
}

export function stageProposedEdit(
  _ydoc: Y.Doc,
  _params: {
    fileId: string;
    proposedContent: string;
    summary: string;
    authorMessageId?: string;
  }
): ProposedEditRecord {
  throw new NotImplementedError("stageProposedEdit");
}

export function acceptProposedEdit(
  _ydoc: Y.Doc,
  _editId: string,
  _options?: { force?: boolean }
):
  | { ok: true }
  | { ok: false; reason: "conflict" | "not_found"; currentContent?: string } {
  throw new NotImplementedError("acceptProposedEdit");
}

export function rejectProposedEdit(_ydoc: Y.Doc, _editId: string): void {
  throw new NotImplementedError("rejectProposedEdit");
}
