import type * as Y from "yjs";
import { NotImplementedError } from "../../shared/contracts";

export function buildMarkdownExport(_ydoc: Y.Doc): string {
  throw new NotImplementedError("buildMarkdownExport");
}

export function buildZipExport(_ydoc: Y.Doc): Uint8Array {
  throw new NotImplementedError("buildZipExport");
}
