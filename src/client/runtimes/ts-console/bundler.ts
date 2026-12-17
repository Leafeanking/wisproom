import { NotImplementedError } from "../../../shared/contracts";

export function resolveVirtualImport(
  _specifier: string,
  _importerPath: string,
  _filesByPath: ReadonlyMap<string, string>
):
  | { kind: "virtual"; resolvedPath: string }
  | { kind: "external-esm"; url: string } {
  throw new NotImplementedError("resolveVirtualImport");
}

export async function bundleVirtualWorkspace(_params: {
  filesByPath: ReadonlyMap<string, string>;
  entrypointPath: string;
}): Promise<{ code: string; warnings: string[] }> {
  throw new NotImplementedError("bundleVirtualWorkspace");
}
