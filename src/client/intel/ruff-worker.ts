import initRuff, { Workspace, type Diagnostic } from "@astral-sh/ruff-wasm-web";
import ruffWasmUrl from "@astral-sh/ruff-wasm-web/ruff_wasm_bg.wasm?url";

interface RuffCheckRequest {
  requestId: number;
  fileId: string;
  code: string;
}

let ruffReadyPromise: Promise<Workspace> | null = null;

async function getRuffWorkspace(): Promise<Workspace> {
  if (!ruffReadyPromise) {
    ruffReadyPromise = (async () => {
      await initRuff({ module_or_path: ruffWasmUrl });
      return new Workspace(Workspace.defaultSettings());
    })();
  }
  return ruffReadyPromise;
}

self.addEventListener("message", async (event: MessageEvent<RuffCheckRequest>) => {
  const req = event.data;
  if (!req || typeof req.code !== "string") return;

  try {
    const workspace = await getRuffWorkspace();
    const diagnostics = workspace.check(req.code) as Diagnostic[];
    self.postMessage({
      requestId: req.requestId,
      fileId: req.fileId,
      diagnostics: Array.isArray(diagnostics) ? diagnostics : [],
    });
  } catch {
    self.postMessage({
      requestId: req.requestId,
      fileId: req.fileId,
      diagnostics: [],
    });
  }
});
