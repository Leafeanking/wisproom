import type {
  ExecutionLogEntry,
  PostgresResultTable,
} from "../../../shared/contracts";

interface PgWorkerResponse {
  runId: string;
  ok: boolean;
  pgTable?: PostgresResultTable;
  error?: string;
  durationMs: number;
}

let pgWorker: Worker | null = null;
let activeCancel: (() => void) | null = null;

function getPgWorker(): Worker {
  if (!pgWorker) {
    pgWorker = new Worker(new URL("./pglite.worker.ts", import.meta.url), {
      type: "module",
    });
  }
  return pgWorker;
}

export function stopPostgresRun(): void {
  if (activeCancel) {
    const cancel = activeCancel;
    activeCancel = null;
    cancel();
  }
  if (pgWorker) {
    pgWorker.terminate();
    pgWorker = null;
  }
}

export async function runPostgresWorkspace(params: {
  schemaSql: string;
  querySql: string;
  timeoutMs?: number;
}): Promise<ExecutionLogEntry> {
  const startedAt = Date.now();
  const runId = crypto.randomUUID();
  const timeoutMs = params.timeoutMs ?? 20_000;
  const worker = getPgWorker();

  return new Promise<ExecutionLogEntry>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (activeCancel === cancelByUser) {
        activeCancel = null;
      }
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
    };

    const cancelByUser = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        id: runId,
        timestamp: startedAt,
        template: "postgres",
        stdout: "",
        stderr: "Execution stopped by user.\n",
        exitCode: 130,
        durationMs: Math.max(1, Date.now() - startedAt),
        timedOut: true,
      });
    };
    activeCancel = cancelByUser;

    const onMessage = (event: MessageEvent<PgWorkerResponse>) => {
      const data = event.data;
      if (!data || data.runId !== runId || settled) return;
      settled = true;
      cleanup();

      if (data.ok && data.pgTable) {
        resolve({
          id: runId,
          timestamp: startedAt,
          template: "postgres",
          stdout: "",
          stderr: "",
          exitCode: 0,
          durationMs: data.durationMs,
          pgTable: data.pgTable,
        });
      } else {
        resolve({
          id: runId,
          timestamp: startedAt,
          template: "postgres",
          stdout: "",
          stderr: data.error ?? "PostgreSQL query failed",
          exitCode: 1,
          durationMs: data.durationMs,
        });
      }
    };

    const onError = (ev: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        id: runId,
        timestamp: startedAt,
        template: "postgres",
        stdout: "",
        stderr: ev.message || "PostgreSQL worker error",
        exitCode: 1,
        durationMs: Math.max(1, Date.now() - startedAt),
      });
    };

    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      stopPostgresRun();
      resolve({
        id: runId,
        timestamp: startedAt,
        template: "postgres",
        stdout: "",
        stderr: "PostgreSQL execution timed out",
        exitCode: 1,
        durationMs: Math.max(1, Date.now() - startedAt),
        timedOut: true,
      });
    }, timeoutMs);

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage({
      type: "run",
      runId,
      schemaSql: params.schemaSql,
      querySql: params.querySql,
    });
  });
}
