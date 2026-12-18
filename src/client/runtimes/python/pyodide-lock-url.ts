interface PyodideLockPackage {
  file_name?: string;
  [key: string]: unknown;
}

interface PyodideLockJson {
  info?: {
    version?: string;
    [key: string]: unknown;
  };
  packages?: Record<string, PyodideLockPackage>;
  [key: string]: unknown;
}

export function rewritePyodideLockfileUrls(rawLockJson: string): string {
  const parsed = JSON.parse(rawLockJson) as PyodideLockJson;
  const version = parsed.info?.version;
  if (!version || !parsed.packages || typeof parsed.packages !== "object") {
    return rawLockJson;
  }

  const cdnBase = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`;
  for (const pkg of Object.values(parsed.packages)) {
    if (
      pkg &&
      typeof pkg.file_name === "string" &&
      pkg.file_name.length > 0 &&
      !/^https?:\/\//i.test(pkg.file_name)
    ) {
      pkg.file_name = `${cdnBase}${pkg.file_name.replace(/^\/+/, "")}`;
    }
  }

  return JSON.stringify(parsed);
}

export function collectWorkspacePythonImportsSource(
  files: ReadonlyArray<readonly [string, string]>
): string {
  return files
    .filter(([filePath]) => filePath.endsWith(".py"))
    .map(([, content]) => content)
    .join("\n");
}
