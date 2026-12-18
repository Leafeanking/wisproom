import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  runTsConsoleWorkspace,
  stopTsSandboxRun,
} from "../../src/client/runtimes/ts-console/sandbox-runner";
import * as bundler from "../../src/client/runtimes/ts-console/bundler";

const ROOT = path.resolve(__dirname, "../..");

describe("TS/JS Console Sandbox Blob Worker Isolation", () => {
  afterEach(() => {
    stopTsSandboxRun();
    vi.restoreAllMocks();
  });

  it("spawns a dedicated module Worker for user code and terminates it immediately on stop", () => {
    const consoleJs = fs.readFileSync(
      path.join(ROOT, "public/sandbox/console.js"),
      "utf8"
    );

    const parentMessages: unknown[] = [];
    const windowListeners = new Map<string, Array<(ev: unknown) => void>>();
    const createdBlobUrls: string[] = [];
    const revokedBlobUrls: string[] = [];
    let urlSeq = 0;

    class MockWorker {
      static instances: MockWorker[] = [];
      terminated = false;
      onmessage: ((ev: { data: unknown }) => void) | null = null;
      onerror: ((ev: { message?: string }) => void) | null = null;
      listeners = new Map<string, Array<(ev: unknown) => void>>();
      constructor(
        public readonly url: string,
        public readonly opts?: WorkerOptions
      ) {
        MockWorker.instances.push(this);
      }
      addEventListener(type: string, cb: (ev: unknown) => void) {
        const list = this.listeners.get(type) ?? [];
        list.push(cb);
        this.listeners.set(type, list);
      }
      emitMessage(data: unknown) {
        this.onmessage?.({ data });
        for (const cb of this.listeners.get("message") ?? []) {
          cb({ data });
        }
      }
      terminate() {
        this.terminated = true;
      }
    }

    const parentRef = {
      postMessage(msg: unknown) {
        parentMessages.push(msg);
      },
    };

    const sandboxWindow = {
      parent: parentRef,
      addEventListener(type: string, cb: (ev: unknown) => void) {
        const list = windowListeners.get(type) ?? [];
        list.push(cb);
        windowListeners.set(type, list);
      },
    };

    const createdBlobs: Array<{ parts: unknown[]; options?: BlobPropertyBag }> = [];
    const context = {
      window: sandboxWindow,
      Worker: MockWorker,
      Blob: class MockBlob {
        constructor(
          public readonly parts: unknown[],
          public readonly options?: BlobPropertyBag
        ) {
          createdBlobs.push({ parts, options });
        }
      },
      URL: {
        createObjectURL: () => {
          urlSeq += 1;
          const u = `blob:null/mock-${urlSeq}`;
          createdBlobUrls.push(u);
          return u;
        },
        revokeObjectURL: (u: string) => {
          revokedBlobUrls.push(u);
        },
      },
    };

    vm.runInNewContext(consoleJs, context);

    expect(parentMessages[0]).toEqual({ type: "ready", runId: "init" });

    const onWindowMessage = (data: unknown) => {
      for (const cb of windowListeners.get("message") ?? []) {
        cb({ source: parentRef, data });
      }
    };

    onWindowMessage({
      type: "run",
      runId: "run-1",
      code: "console.log('hi');",
    });

    expect(MockWorker.instances).toHaveLength(1);
    const worker1 = MockWorker.instances[0];
    expect(worker1.opts).toBeUndefined();
    expect(worker1.terminated).toBe(false);

    // Worker bootstrap script must be valid classic-script syntax (no top-level await)
    const workerBootstrapSource = String(createdBlobs[1]?.parts[0] ?? "");
    expect(() => new vm.Script(workerBootstrapSource)).not.toThrow();

    // Worker relays stdout and result to parent, then terminates + revokes blob URLs
    worker1.emitMessage({ type: "stdout", runId: "run-1", payload: "hi\n" });
    worker1.emitMessage({ type: "result", runId: "run-1", durationMs: 4 });

    expect(parentMessages).toContainEqual({
      type: "stdout",
      runId: "run-1",
      payload: "hi\n",
    });
    expect(parentMessages).toContainEqual({
      type: "result",
      runId: "run-1",
      durationMs: 4,
    });
    expect(worker1.terminated).toBe(true);
    expect(revokedBlobUrls.length).toBeGreaterThanOrEqual(createdBlobUrls.length);

    // Second run with infinite loop is terminated immediately on stop message
    onWindowMessage({
      type: "run",
      runId: "run-2",
      code: "while (true) {}",
    });
    expect(MockWorker.instances).toHaveLength(2);
    const worker2 = MockWorker.instances[1];
    expect(worker2.terminated).toBe(false);

    onWindowMessage({ type: "stop", runId: "run-2" });
    expect(worker2.terminated).toBe(true);
  });

  it("posts stop message to sandbox iframe when stopTsSandboxRun() cancels an active run", async () => {
    vi.spyOn(bundler, "bundleVirtualWorkspace").mockResolvedValue({
      code: "while (true) {}",
      warnings: [],
    });

    const postedMessages: unknown[] = [];
    const fakeContentWindow = {
      postMessage: (msg: unknown) => {
        postedMessages.push(msg);
      },
    };

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      const el = origCreateElement(tag);
      if (tag.toLowerCase() === "iframe") {
        Object.defineProperty(el, "contentWindow", {
          configurable: true,
          value: fakeContentWindow,
        });
      }
      return el;
    }) as typeof document.createElement);

    const runPromise = runTsConsoleWorkspace({
      filesByPath: new Map([["index.ts", "while (true) {}"]]),
      entrypointPath: "index.ts",
      timeoutMs: 10_000,
    });

    // Wait a tick so bundleVirtualWorkspace resolves and iframe is mounted
    await new Promise((r) => setTimeout(r, 10));
    stopTsSandboxRun();

    const entry = await runPromise;
    expect(entry.exitCode).toBe(130);
    expect(entry.timedOut).toBe(true);
    expect(
      postedMessages.some(
        (m) =>
          typeof m === "object" &&
          m !== null &&
          (m as { type?: string }).type === "stop"
      )
    ).toBe(true);
  });
});
