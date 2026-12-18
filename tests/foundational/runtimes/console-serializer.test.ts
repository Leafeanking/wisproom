import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatConsoleArgs,
  sanitizeSandboxStack,
} from "../../../src/client/runtimes/console-formatter";
import {
  StandbyWorkerPool,
  type WorkerLike,
} from "../../../src/client/runtimes/python/standby-pool";
import { ExecutionCancelledError } from "../../../src/shared/contracts";
import { parseRoomInput } from "../../../src/shared/room-id";

describe("Console Serialization, Worker Stop Cancellation & Room Input Parsing", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats Map, Set, BigInt, Error, undefined, shared references, and circular structures without dropping entries", () => {
    const map = new Map<unknown, unknown>([
      ["k", 7],
      [2, { ok: true }],
    ]);
    const set = new Set(["a", "b"]);
    const shared = { nested: 1 };
    const circular: Record<string, unknown> = { name: "root" };
    circular.self = circular;

    expect(formatConsoleArgs([map, set])).toBe(
      "Map(2) { 'k' => 7, 2 => { ok: true } } Set(2) { 'a', 'b' }"
    );
    expect(formatConsoleArgs([42n, undefined, null, -0])).toBe(
      "42n undefined null -0"
    );
    expect(formatConsoleArgs([{ a: shared, b: shared }])).toBe(
      "{ a: { nested: 1 }, b: { nested: 1 } }"
    );
    expect(formatConsoleArgs([circular])).toBe(
      "{ name: 'root', self: [Circular] }"
    );

    const sanitized = sanitizeSandboxStack(
      "Error: boom\n    at blob:null/12345678-1234-4abc-9def-1234567890ab:3:7"
    );
    expect(sanitized).toContain("<sandbox>:3:7");
    expect(sanitized).not.toContain("blob:null/");
  });

  it("immediately cancels hung workers via cancelActive() with ExecutionCancelledError and keeps a warm standby worker", async () => {
    class FakeWorker implements WorkerLike {
      terminated = false;
      listeners = new Set<(e: MessageEvent) => void>();
      constructor(
        public readonly id: number,
        private readonly hang: boolean
      ) {}
      postMessage() {
        if (this.hang) return;
        queueMicrotask(() => {
          for (const l of this.listeners) {
            l({ data: { id: this.id } } as MessageEvent);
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
    const pool = new StandbyWorkerPool<string, { id: number }>(() => {
      const idx = spawned.length + 1;
      const w = new FakeWorker(idx, idx === 1);
      spawned.push(w);
      return w;
    }, 30_000);

    const pending = pool.execute("while True: pass");
    expect(pool.cancelActive()).toBe(true);
    await expect(pending).rejects.toBeInstanceOf(ExecutionCancelledError);
    expect(spawned[0].terminated).toBe(true);

    const next = await pool.execute("print(1)");
    expect(next.id).toBe(2);
    pool.dispose();
  });

  it("parses bare 21-char room IDs, /r/<id> paths, and full invite URLs while rejecting invalid inputs", () => {
    const id = "1N7IbMBQN3JGSyBNMi9yz";
    expect(parseRoomInput(id)).toBe(id);
    expect(parseRoomInput(`  /r/${id}  `)).toBe(id);
    expect(parseRoomInput(`https://example.com/r/${id}`)).toBe(id);
    expect(parseRoomInput(`http://localhost:5173/r/${id}?foo=bar`)).toBe(id);

    expect(parseRoomInput("")).toBeNull();
    expect(parseRoomInput("too-short")).toBeNull();
    expect(parseRoomInput("https://example.com/other/1N7IbMBQN3JGSyBNMi9yz")).toBeNull();
  });
});
