import { PGlite } from "@electric-sql/pglite";
import { PostgresResetCoordinator, type PgliteAdapter } from "./reset-strategy";

interface PgRunRequest {
  type: "run";
  runId: string;
  schemaSql: string;
  querySql: string;
}

function normalizeCell(
  value: unknown
): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "bigint") {
    const asNum = Number(value);
    return Number.isSafeInteger(asNum) ? asNum : value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function createPgliteAdapter(): Promise<PgliteAdapter> {
  let db: PGlite | null = null;

  const init = async (loadDataDir?: Blob) => {
    if (db && !db.closed) {
      await db.close().catch(() => {});
    }
    db = await PGlite.create(loadDataDir ? { loadDataDir } : undefined);
  };

  return init().then(() => ({
    async exec(sql: string) {
      if (!db || db.closed) {
        await init();
      }
      const results = await db!.exec(sql);
      if (results.length === 0) {
        return { columns: [], rows: [], affectedRows: 0 };
      }

      // Prefer the last result set that returned columns (handles multi-statement scripts)
      const withFields = [...results]
        .reverse()
        .find((r) => r.fields && r.fields.length > 0);
      const target = withFields ?? results[results.length - 1];
      const columns = (target.fields ?? []).map((f) => f.name);
      const rows = (target.rows ?? []).map((row) =>
        columns.map((col) => normalizeCell((row as Record<string, unknown>)[col]))
      );

      return {
        columns,
        rows,
        ...(target.affectedRows !== undefined
          ? { affectedRows: target.affectedRows }
          : {}),
      };
    },
    async dumpSnapshot() {
      return db!.dumpDataDir("none");
    },
    async restoreSnapshot(snapshot: Uint8Array | Blob) {
      const blob =
        snapshot instanceof Blob
          ? snapshot
          : new Blob([new Uint8Array(snapshot)]);
      await init(blob);
    },
  }));
}

const coordinator = new PostgresResetCoordinator(createPgliteAdapter);

self.addEventListener("message", async (event: MessageEvent<PgRunRequest>) => {
  const req = event.data;
  if (!req || req.type !== "run") return;

  const startedAt = performance.now();
  try {
    const result = await coordinator.runQuery({
      schemaSql: req.schemaSql,
      querySql: req.querySql,
    });
    self.postMessage({
      runId: req.runId,
      ok: true,
      pgTable: {
        columns: result.columns,
        rows: result.rows,
        ...(result.affectedRows !== undefined
          ? { affectedRows: result.affectedRows }
          : {}),
      },
      durationMs: result.durationMs,
    });
  } catch (err) {
    self.postMessage({
      runId: req.runId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    });
  }
});
