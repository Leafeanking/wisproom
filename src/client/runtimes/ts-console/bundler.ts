import * as esbuild from "esbuild-wasm";
import esbuildWasmUrl from "esbuild-wasm/esbuild.wasm?url";
import { PathTraversalError } from "../../../shared/contracts";
import { normalizeVirtualPath } from "../sandbox-protocol";

const ESBUILD_INIT_KEY = Symbol.for("wisproom.esbuildInitPromise");

interface GlobalWithEsbuildInit {
  [ESBUILD_INIT_KEY]?: Promise<void>;
}

async function ensureEsbuildInitialized(): Promise<void> {
  const g = globalThis as GlobalWithEsbuildInit;
  if (!g[ESBUILD_INIT_KEY]) {
    g[ESBUILD_INIT_KEY] = Promise.resolve()
      .then(() =>
        esbuild.initialize({
          wasmURL: esbuildWasmUrl,
          worker: true,
        })
      )
      .catch((err: unknown) => {
        if (
          err instanceof Error &&
          err.message.includes('Cannot call "initialize" more than once')
        ) {
          return;
        }
        delete g[ESBUILD_INIT_KEY];
        throw err;
      });
  }
  await g[ESBUILD_INIT_KEY];
}

const VIRTUAL_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".css", ".json"];

function resolveRelativePosix(importerPath: string, specifier: string): string {
  const importerNormalized = normalizeVirtualPath(importerPath);
  const importerDirParts = importerNormalized.split("/").slice(0, -1);
  const combined = [...importerDirParts, ...specifier.split("/")];
  const resolved: string[] = [];

  for (const segment of combined) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (resolved.length === 0) {
        throw new PathTraversalError(
          `Relative import escapes workspace boundary: ${specifier}`
        );
      }
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }

  if (resolved.length === 0) {
    throw new PathTraversalError(`Invalid relative import: ${specifier}`);
  }
  return resolved.join("/");
}

function getEsbuildLoader(filePath: string): esbuild.Loader {
  if (filePath.endsWith(".tsx")) return "tsx";
  if (filePath.endsWith(".ts")) return "ts";
  if (filePath.endsWith(".jsx")) return "jsx";
  if (filePath.endsWith(".css")) return "css";
  if (filePath.endsWith(".json")) return "json";
  return "js";
}

export function resolveVirtualImport(
  specifier: string,
  importerPath: string,
  filesByPath: ReadonlyMap<string, string>
):
  | { kind: "virtual"; resolvedPath: string }
  | { kind: "external-esm"; url: string } {
  if (specifier.startsWith("https://") || specifier.startsWith("http://")) {
    return { kind: "external-esm", url: specifier };
  }

  if (specifier.startsWith("/")) {
    throw new PathTraversalError(
      `Absolute virtual import is forbidden: ${specifier}`
    );
  }

  const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
  if (!isRelative) {
    return {
      kind: "external-esm",
      url: `https://esm.sh/${specifier}`,
    };
  }

  const baseTarget = resolveRelativePosix(importerPath, specifier);
  const candidates: string[] = [baseTarget];
  for (const ext of VIRTUAL_EXTS) {
    candidates.push(`${baseTarget}${ext}`);
  }
  for (const ext of [".ts", ".tsx", ".js", ".jsx", ".mjs"]) {
    candidates.push(`${baseTarget}/index${ext}`);
  }

  for (const candidate of candidates) {
    if (filesByPath.has(candidate)) {
      return { kind: "virtual", resolvedPath: candidate };
    }
  }

  return { kind: "virtual", resolvedPath: baseTarget };
}

export async function bundleVirtualWorkspace(params: {
  filesByPath: ReadonlyMap<string, string>;
  entrypointPath: string;
  stubCss?: boolean;
  resolveExternalUrl?: (specifier: string, defaultUrl: string) => string;
}): Promise<{ code: string; warnings: string[] }> {
  await ensureEsbuildInitialized();

  const normalizedFiles = new Map<string, string>();
  for (const [rawPath, content] of params.filesByPath.entries()) {
    normalizedFiles.set(normalizeVirtualPath(rawPath), content);
  }
  const entry = normalizeVirtualPath(params.entrypointPath);

  const virtualPlugin: esbuild.Plugin = {
    name: "wisproom-virtual-fs",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === "entry-point") {
          return {
            path: normalizeVirtualPath(args.path),
            namespace: "virtual-fs",
          };
        }

        const importer =
          args.importer && args.importer.length > 0 ? args.importer : entry;
        const resolved = resolveVirtualImport(
          args.path,
          importer,
          normalizedFiles
        );

        if (resolved.kind === "external-esm") {
          const finalUrl = params.resolveExternalUrl
            ? params.resolveExternalUrl(args.path, resolved.url)
            : resolved.url;
          return {
            path: finalUrl,
            external: true,
          };
        }

        return {
          path: resolved.resolvedPath,
          namespace: "virtual-fs",
        };
      });

      build.onLoad({ filter: /.*/, namespace: "virtual-fs" }, (args) => {
        const contents = normalizedFiles.get(args.path);
        if (contents === undefined) {
          return {
            errors: [
              {
                text: `Virtual file not found: ${args.path}`,
              },
            ],
          };
        }
        const stubCss = params.stubCss ?? true;
        if (stubCss && args.path.endsWith(".css")) {
          return {
            contents: "export {};\n",
            loader: "js",
          };
        }
        return {
          contents,
          loader: getEsbuildLoader(args.path),
        };
      });
    },
  };

  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    plugins: [virtualPlugin],
  });

  const jsFile = result.outputFiles.find((f) => !f.path.endsWith(".css"));
  const warnings = result.warnings.map((w) => w.text);

  return {
    code: jsFile ? jsFile.text : "",
    warnings,
  };
}
