import { normalizeVirtualPath } from "../sandbox-protocol";
import { bundleVirtualWorkspace } from "../ts-console/bundler";

export interface BuiltReactPreview {
  code: string;
  css: string;
  warnings: string[];
}

const REACT_VERSION = "19.1.0";

const PINNED_REACT_URLS: Record<string, string> = {
  react: `https://esm.sh/react@${REACT_VERSION}`,
  "react/jsx-runtime": `https://esm.sh/react@${REACT_VERSION}/jsx-runtime`,
  "react/jsx-dev-runtime": `https://esm.sh/react@${REACT_VERSION}/jsx-dev-runtime`,
  "react-dom": `https://esm.sh/react-dom@${REACT_VERSION}`,
  "react-dom/client": `https://esm.sh/react-dom@${REACT_VERSION}/client`,
  "react-dom/server": `https://esm.sh/react-dom@${REACT_VERSION}/server`,
};

function resolveReactPreviewExternalUrl(
  specifier: string,
  defaultUrl: string
): string {
  const pinned = PINNED_REACT_URLS[specifier];
  if (pinned) {
    return pinned;
  }
  if (
    !specifier.startsWith("http://") &&
    !specifier.startsWith("https://") &&
    !defaultUrl.includes("deps=")
  ) {
    const separator = defaultUrl.includes("?") ? "&" : "?";
    return `${defaultUrl}${separator}deps=react@${REACT_VERSION},react-dom@${REACT_VERSION}`;
  }
  return defaultUrl;
}

export async function buildReactPreviewBundle(params: {
  filesByPath: ReadonlyMap<string, string>;
  entrypointPath: string;
}): Promise<BuiltReactPreview> {
  const virtualFiles = new Map<string, string>();
  const cssParts: string[] = [];

  for (const [rawPath, content] of params.filesByPath.entries()) {
    const normalized = normalizeVirtualPath(rawPath);
    if (normalized.endsWith(".css")) {
      cssParts.push(content);
    }
    virtualFiles.set(normalized, content);
  }

  const entryNormalized = normalizeVirtualPath(params.entrypointPath);
  const mountEntry = "__preview_mount__.tsx";
  const mountSource = [
    `import React from "https://esm.sh/react@${REACT_VERSION}";`,
    `import { createRoot } from "https://esm.sh/react-dom@${REACT_VERSION}/client";`,
    `import App from "./${entryNormalized}";`,
    "",
    'const container = document.getElementById("root");',
    "if (container) {",
    "  const root = createRoot(container);",
    "  root.render(React.createElement(App));",
    "}",
    "",
  ].join("\n");

  virtualFiles.set(mountEntry, mountSource);

  const bundled = await bundleVirtualWorkspace({
    filesByPath: virtualFiles,
    entrypointPath: mountEntry,
    stubCss: true,
    resolveExternalUrl: resolveReactPreviewExternalUrl,
  });

  return {
    code: bundled.code,
    css: cssParts.join("\n"),
    warnings: bundled.warnings,
  };
}
