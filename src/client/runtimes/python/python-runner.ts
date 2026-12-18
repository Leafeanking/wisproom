import {
  ExecutionCancelledError,
  ExecutionTimeoutError,
  type ExecutionLogEntry,
} from "../../../shared/contracts";
import { StandbyWorkerPool, type WorkerLike } from "./standby-pool";

interface PyodideWorkerReq {
  type: "run";
  runId: string;
  files: Array<[string, string]>;
  entrypointPath: string;
}

interface PyodideWorkerRes {
  runId: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

let pool: StandbyWorkerPool<PyodideWorkerReq, PyodideWorkerRes> | null = null;

function getPool(): StandbyWorkerPool<PyodideWorkerReq, PyodideWorkerRes> {
  if (!pool) {
    pool = new StandbyWorkerPool<PyodideWorkerReq, PyodideWorkerRes>(
      () =>
        new Worker(new URL("./pyodide.worker.ts", import.meta.url), {
          type: "module",
        }) as unknown as WorkerLike,
      20_000
    );
  }
  return pool;
}

export function stopPythonRun(): void {
  if (pool) {
    pool.cancelActive(new ExecutionCancelledError());
  }
}

export function disposePythonPool(): void {
  if (pool) {
    pool.dispose();
    pool = null;
  }
}

export async function runPythonWorkspace(params: {
  filesByPath: ReadonlyMap<string, string>;
  entrypointPath: string;
}): Promise<ExecutionLogEntry> {
  const startedAt = Date.now();
  const runId = crypto.randomUUID();

  try {
    const res = await getPool().execute({
      type: "run",
      runId,
      files: Array.from(params.filesByPath.entries()),
      entrypointPath: params.entrypointPath,
    });
    return {
      id: runId,
      timestamp: startedAt,
      template: "python",
      stdout: res.stdout,
      stderr: res.stderr,
      exitCode: res.exitCode,
      durationMs: res.durationMs,
    };
  } catch (err) {
    const cancelled = err instanceof ExecutionCancelledError;
    const timedOut = err instanceof ExecutionTimeoutError || cancelled;
    return {
      id: runId,
      timestamp: startedAt,
      template: "python",
      stdout: "",
      stderr: err instanceof Error ? err.message : String(err),
      exitCode: cancelled ? 130 : 1,
      durationMs: Math.max(1, Date.now() - startedAt),
      ...(timedOut ? { timedOut: true } : {}),
    };
  }
}
