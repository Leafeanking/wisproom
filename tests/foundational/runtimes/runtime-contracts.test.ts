import { describe, expect, it, vi } from "vitest";
import {
  ExecutionTimeoutError,
  PathTraversalError,
} from "../../../src/shared/contracts";
import {
  normalizeVirtualPath,
  validateSandboxMessage,
} from "../../../src/client/runtimes/sandbox-protocol";
import { resolveVirtualImport } from "../../../src/client/runtimes/ts-console/bundler";
import {
  StandbyWorkerPool,
  type WorkerLike,
} from "../../../src/client/runtimes/python/standby-pool";
import {
  PostgresResetCoordinator,
  type PgliteAdapter,
} from "../../../src/client/runtimes/postgres/reset-strategy";

describe("Runtime Security & Execution Contracts", () => {
  it("validates sandbox postMessage strictly by origin==='null', expected source, and schema", () => {
    const iframeWin = { tag: "expected-iframe" };
    const otherWin = { tag: "foreign-window" };

    expect(
      validateSandboxMessage(
        {
          origin: "null",
          source: iframeWin,
          data: { type: "stdout", runId: "r1", payload: "hello\n" },
        },
        iframeWin
      )
    ).toEqual({ type: "stdout", runId: "r1", payload: "hello\n" });

    // Reject non-null origins, mismatched source, or invalid types
    expect(
      validateSandboxMessage(
        {
          origin: "https://example.com",
          source: iframeWin,
          data: { type: "stdout", runId: "r1", payload: "hi" },
        },
        iframeWin
      )
    ).toBeNull();

    expect(
      validateSandboxMessage(
        {
          origin: "null",
          source: otherWin,
          data: { type: "stdout", runId: "r1", payload: "hi" },
        },
        iframeWin
      )
    ).toBeNull();

    expect(
      validateSandboxMessage(
        {
          origin: "null",
          source: iframeWin,
          data: { type: "evil_op", runId: 123 },
        },
        iframeWin
      )
    ).toBeNull();
  });

  it("normalizes virtual FS paths and rejects traversal attacks", () => {
    expect(normalizeVirtualPath("src//utils/./parser.py")).toBe(
      "src/utils/parser.py"
    );

    for (const bad of [
      "../secret.py",
      "src/../../etc/passwd",
      "/etc/passwd",
      "C:\\Windows\\system.ini",
      "bad\0file.py",
      "",
    ]) {
      expect(() => normalizeVirtualPath(bad)).toThrow(PathTraversalError);
    }
  });

  it("resolves local relative imports in virtual FS and rewrites bare npm specifiers to esm.sh", () => {
    const files = new Map<string, string>([
      ["src/index.ts", "import { add } from './math';"],
      ["src/math.ts", "export const add = (a: number, b: number) => a + b;"],
      ["src/ui/index.tsx", "export const Btn = () => null;"],
    ]);

    expect(resolveVirtualImport("./math", "src/index.ts", files)).toEqual({
      kind: "virtual",
      resolvedPath: "src/math.ts",
    });
    expect(resolveVirtualImport("./ui", "src/index.ts", files)).toEqual({
      kind: "virtual",
      resolvedPath: "src/ui/index.tsx",
    });
    expect(resolveVirtualImport("lodash/debounce", "src/index.ts", files)).toEqual({
      kind: "external-esm",
      url: "https://esm.sh/lodash/debounce",
    });
  });

  it("terminates hung Pyodide workers on hard timeout and promotes a warm standby worker", async () => {
    vi.useFakeTimers();

    class FakeWorker implements WorkerLike {
      terminated = false;
      listeners = new Set<(e: MessageEvent) => void>();
      constructor(public readonly id: number, private readonly hangOnRun: boolean) {}
      postMessage(msg: unknown) {
        if (this.hangOnRun) return;
        queueMicrotask(() => {
          for (const l of this.listeners) {
            l({ data: { ok: true, id: this.id, msg } } as MessageEvent);
          }
        });
      }
      terminate() {
        this.terminated = true;
      }
      addEventListener(_t: string, l: (e: MessageEvent) => void) {
        this.listeners.add(l);
      }
      removeEventListener(_t: string, l: (e: MessageEvent) => void) {
        this.listeners.delete(l);
      }
    }

    const spawned: FakeWorker[] = [];
    const pool = new StandbyWorkerPool<string, { ok: boolean; id: number }>(
      () => {
        const idx = spawned.length + 1;
        const w = new FakeWorker(idx, idx === 1); // first worker hangs
        spawned.push(w);
        return w;
      },
      100
    );

    const p1 = pool.execute("while True: pass");
    const [settled] = await Promise.allSettled([
      p1,
      vi.advanceTimersByTimeAsync(110),
    ]);
    expect(settled.status).toBe("rejected");
    if (settled.status === "rejected") {
      expect(settled.reason).toBeInstanceOf(ExecutionTimeoutError);
    }

    expect(spawned[0].terminated).toBe(true);
    // Warm standby worker #2 was promoted; worker #3 warmed in background
    const res2 = await pool.execute("print(42)");
    expect(res2.id).toBe(2);
    expect(spawned.length).toBeGreaterThanOrEqual(3);

    pool.dispose();
    vi.useRealTimers();
  });

  it("caches PGlite snapshots by schema.sql hash and resets deterministically on every run", async () => {
    const execCalls: string[] = [];
    let snapshotCount = 0;
    let restoreCount = 0;

    const adapter: PgliteAdapter = {
      async exec(sql: string) {
        execCalls.push(sql);
        return { columns: ["cnt"], rows: [[2]], affectedRows: 1 };
      },
      async dumpSnapshot() {
        snapshotCount += 1;
        return new Uint8Array([1, 2, 3, snapshotCount]);
      },
      async restoreSnapshot() {
        restoreCount += 1;
      },
    };

    const coordinator = new PostgresResetCoordinator(async () => adapter);

    const r1 = await coordinator.runQuery({
      schemaSql: "CREATE TABLE t (id INT);",
      querySql: "DELETE FROM t;",
    });
    expect(r1.usedCachedSnapshot).toBe(false);
    expect(snapshotCount).toBe(1);

    const r2 = await coordinator.runQuery({
      schemaSql: "CREATE TABLE t (id INT);",
      querySql: "SELECT count(*) FROM t;",
    });
    expect(r2.usedCachedSnapshot).toBe(true);
    expect(restoreCount).toBe(1);

    const r3 = await coordinator.runQuery({
      schemaSql: "CREATE TABLE t (id INT, name TEXT);",
      querySql: "SELECT count(*) FROM t;",
    });
    expect(r3.usedCachedSnapshot).toBe(false);
    expect(snapshotCount).toBe(2);
  });
});
