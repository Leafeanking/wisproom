import { normalizeVirtualPath } from "../sandbox-protocol";
import { collectWorkspacePythonImportsSource } from "./pyodide-lock-url";

interface PyodideRunRequest {
  type: "run";
  runId: string;
  files: Array<[string, string]>;
  entrypointPath: string;
}

interface PyodideInstance {
  FS: {
    mkdirTree(path: string): void;
    writeFile(path: string, data: string): void;
    readdir(path: string): string[];
    stat(path: string): { mode: number };
    isDir(mode: number): boolean;
    unlink(path: string): void;
    rmdir(path: string): void;
  };
  loadPackagesFromImports(code: string): Promise<void>;
  runPythonAsync(code: string): Promise<unknown>;
  globals: {
    set(name: string, value: unknown): void;
    get(name: string): unknown;
  };
}

let pyodidePromise: Promise<PyodideInstance> | null = null;

async function getPyodide(): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const pyodideModuleUrl = "/assets/pyodide/pyodide.mjs";
      const pyodideModule = (await import(
        /* @vite-ignore */ pyodideModuleUrl
      )) as {
        loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInstance>;
      };
      return pyodideModule.loadPyodide({
        indexURL: "/assets/pyodide/",
      });
    })();
  }
  return pyodidePromise;
}

function clearWorkspaceFs(pyodide: PyodideInstance, dir: string): void {
  try {
    const entries = pyodide.FS.readdir(dir);
    for (const entry of entries) {
      if (entry === "." || entry === "..") continue;
      const full = `${dir}/${entry}`;
      const st = pyodide.FS.stat(full);
      if (pyodide.FS.isDir(st.mode)) {
        clearWorkspaceFs(pyodide, full);
        pyodide.FS.rmdir(full);
      } else {
        pyodide.FS.unlink(full);
      }
    }
  } catch {
    // Directory may not exist yet
  }
}

self.addEventListener("message", async (event: MessageEvent<PyodideRunRequest>) => {
  const req = event.data;
  if (!req || req.type !== "run") return;

  const startedAt = performance.now();
  let stdout = "";
  let stderr = "";
  let exitCode = 0;

  try {
    const pyodide = await getPyodide();
    pyodide.FS.mkdirTree("/workspace");
    clearWorkspaceFs(pyodide, "/workspace");

    let entrySource = "";
    const normalizedEntry = normalizeVirtualPath(req.entrypointPath);

    for (const [rawPath, content] of req.files) {
      const norm = normalizeVirtualPath(rawPath);
      const fullPath = `/workspace/${norm}`;
      const parentDir = fullPath.slice(0, fullPath.lastIndexOf("/"));
      if (parentDir) {
        pyodide.FS.mkdirTree(parentDir);
      }
      pyodide.FS.writeFile(fullPath, content);
      if (norm === normalizedEntry) {
        entrySource = content;
      }
    }

    const importsSource =
      collectWorkspacePythonImportsSource(req.files) || entrySource;
    try {
      await pyodide.loadPackagesFromImports(importsSource);
    } catch {
      // Pure-workspace relative imports do not resolve to PyPI packages
    }

    pyodide.globals.set("__cc_entry_path", `/workspace/${normalizedEntry}`);
    await pyodide.runPythonAsync(`
import io, os, sys, runpy, traceback

if '/workspace' not in sys.path:
    sys.path.insert(0, '/workspace')
os.chdir('/workspace')

# Clear cached user modules inside /workspace so edits take effect on rerun
for _mod_name, _mod in list(sys.modules.items()):
    _mod_file = getattr(_mod, '__file__', None)
    if isinstance(_mod_file, str) and _mod_file.startswith('/workspace'):
        del sys.modules[_mod_name]

_cc_out = io.StringIO()
_cc_err = io.StringIO()
_orig_out, _orig_err = sys.stdout, sys.stderr
sys.stdout, sys.stderr = _cc_out, _cc_err
_cc_exit = 0

try:
    runpy.run_path(__cc_entry_path, run_name='__main__')
except SystemExit as _se:
    _cc_exit = _se.code if isinstance(_se.code, int) else (0 if _se.code is None else 1)
except BaseException:
    traceback.print_exc(file=_cc_err)
    _cc_exit = 1
finally:
    sys.stdout, sys.stderr = _orig_out, _orig_err

__cc_stdout = _cc_out.getvalue()
__cc_stderr = _cc_err.getvalue()
__cc_exit_code = _cc_exit
`);

    stdout = String(pyodide.globals.get("__cc_stdout") ?? "");
    stderr = String(pyodide.globals.get("__cc_stderr") ?? "");
    exitCode = Number(pyodide.globals.get("__cc_exit_code") ?? 0);
  } catch (err) {
    stderr = err instanceof Error ? err.stack || err.message : String(err);
    exitCode = 1;
  }

  self.postMessage({
    runId: req.runId,
    stdout,
    stderr,
    exitCode,
    durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  });
});
