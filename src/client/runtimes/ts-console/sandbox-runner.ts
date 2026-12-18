import type { ExecutionLogEntry } from "../../../shared/contracts";
import { validateSandboxMessage } from "../sandbox-protocol";
import { bundleVirtualWorkspace } from "./bundler";

let activeTeardown: (() => void) | null = null;

export function stopTsSandboxRun(): void {
  if (activeTeardown) {
    activeTeardown();
    activeTeardown = null;
  }
}

export async function runTsConsoleWorkspace(params: {
  filesByPath: ReadonlyMap<string, string>;
  entrypointPath: string;
  timeoutMs?: number;
}): Promise<ExecutionLogEntry> {
  const startedAt = Date.now();
  const runId = crypto.randomUUID();
  const timeoutMs = params.timeoutMs ?? 8000;

  let bundledCode = "";
  try {
    const bundled = await bundleVirtualWorkspace({
      filesByPath: params.filesByPath,
      entrypointPath: params.entrypointPath,
    });
    bundledCode = bundled.code;
  } catch (err) {
    return {
      id: runId,
      timestamp: startedAt,
      template: "ts-console",
      stdout: "",
      stderr: err instanceof Error ? err.message : String(err),
      exitCode: 1,
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  }

  return new Promise<ExecutionLogEntry>((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.src = "/sandbox/console.html";
    iframe.style.display = "none";
    iframe.setAttribute("aria-hidden", "true");

    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      window.removeEventListener("message", onMessage);
      try {
        iframe.contentWindow?.postMessage({ type: "stop", runId }, "*");
      } catch {
        // Ignore cross-origin or detached iframe errors during teardown
      }
      iframe.remove();
      if (activeTeardown === cancelByUser) {
        activeTeardown = null;
      }
    };

    const finish = (exitCode: number, timedOut = false, durationMs?: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        id: runId,
        timestamp: startedAt,
        template: "ts-console",
        stdout,
        stderr,
        exitCode,
        durationMs: durationMs ?? Math.max(1, Date.now() - startedAt),
        ...(timedOut ? { timedOut: true } : {}),
      });
    };

    const cancelByUser = () => {
      stderr += (stderr ? "\n" : "") + "Execution stopped by user.\n";
      finish(130, true);
    };

    const cancelByTimeout = () => {
      stderr += (stderr ? "\n" : "") + "Execution timed out.\n";
      finish(1, true);
    };

    activeTeardown = cancelByUser;

    const onMessage = (event: MessageEvent) => {
      const msg = validateSandboxMessage(
        {
          origin: event.origin,
          source: event.source,
          data: event.data,
        },
        iframe.contentWindow
      );
      if (!msg) return;

      if (msg.type === "ready" && msg.runId === "init") {
        iframe.contentWindow?.postMessage(
          { type: "run", runId, code: bundledCode },
          "*"
        );
        return;
      }

      if (msg.runId !== runId) return;

      if (msg.type === "stdout" && msg.payload) {
        stdout += msg.payload;
      } else if (msg.type === "stderr" && msg.payload) {
        stderr += msg.payload;
      } else if (msg.type === "error") {
        if (msg.payload) {
          stderr += msg.payload + "\n";
        }
        finish(1, false, msg.durationMs);
      } else if (msg.type === "result") {
        finish(0, false, msg.durationMs);
      }
    };

    window.addEventListener("message", onMessage);
    timer = setTimeout(cancelByTimeout, timeoutMs);
    document.body.appendChild(iframe);
  });
}
