(() => {
  const postToParent = (message) => {
    window.parent.postMessage(message, "*");
  };

  let activeWorker = null;
  let activeRunId = null;
  let activeBlobUrls = [];

  const terminateActiveWorker = () => {
    if (activeWorker) {
      try {
        activeWorker.terminate();
      } catch {
        // Ignore already-terminated worker
      }
      activeWorker = null;
    }
    for (const url of activeBlobUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke errors
      }
    }
    activeBlobUrls = [];
    activeRunId = null;
  };

  const buildWorkerBootstrap = (runId, codeBlobUrl) => `
const runId = ${JSON.stringify(runId)};
const codeBlobUrl = ${JSON.stringify(codeBlobUrl)};

const sanitizeStack = (text) =>
  String(text || "").replace(/blob:null\\/[0-9a-f-]+/gi, "<sandbox>");

const formatValue = (value, depth = 0, seen = new WeakSet(), topLevel = true) => {
  if (typeof value === "string") return topLevel ? value : "'" + value + "'";
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "number") return Object.is(value, -0) ? "-0" : String(value);
  if (typeof value === "boolean") return String(value);
  if (typeof value === "bigint") return value + "n";
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "function") return "[Function: " + (value.name || "anonymous") + "]";
  if (value instanceof Error) return sanitizeStack(value.stack || (value.name + ": " + value.message));
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  if (value instanceof RegExp) return value.toString();

  if (typeof value === "object") {
    if (seen.has(value)) return "[Circular]";
    if (depth >= 4) {
      if (value instanceof Map) return "Map(" + value.size + ") { ... }";
      if (value instanceof Set) return "Set(" + value.size + ") { ... }";
      return Array.isArray(value) ? "[Array]" : "[Object]";
    }
    seen.add(value);
    try {
      if (value instanceof Map) {
        if (value.size === 0) return "Map(0) {}";
        const entries = [];
        for (const [k, v] of value.entries()) {
          entries.push(formatValue(k, depth + 1, seen, false) + " => " + formatValue(v, depth + 1, seen, false));
        }
        return "Map(" + value.size + ") { " + entries.join(", ") + " }";
      }
      if (value instanceof Set) {
        if (value.size === 0) return "Set(0) {}";
        const items = [];
        for (const item of value.values()) {
          items.push(formatValue(item, depth + 1, seen, false));
        }
        return "Set(" + value.size + ") { " + items.join(", ") + " }";
      }
      if (Array.isArray(value)) {
        return "[" + value.map((item) => formatValue(item, depth + 1, seen, false)).join(", ") + "]";
      }
      const keys = Object.keys(value);
      if (keys.length === 0) return "{}";
      return "{ " + keys.map((k) => k + ": " + formatValue(value[k], depth + 1, seen, false)).join(", ") + " }";
    } finally {
      seen.delete(value);
    }
  }
  return String(value);
};

const formatArg = (arg) => formatValue(arg, 0, new WeakSet(), true);

const emitLine = (type, args) => {
  self.postMessage({
    type,
    runId,
    payload: args.map(formatArg).join(" ") + "\\n",
  });
};

console.log = (...args) => emitLine("stdout", args);
console.info = (...args) => emitLine("stdout", args);
console.warn = (...args) => emitLine("stderr", args);
console.error = (...args) => emitLine("stderr", args);

self.addEventListener("error", (ev) => {
  self.postMessage({
    type: "error",
    runId,
    payload: sanitizeStack(ev.error?.stack || ev.message || "Runtime error"),
  });
});

self.addEventListener("unhandledrejection", (ev) => {
  self.postMessage({
    type: "error",
    runId,
    payload: sanitizeStack(ev.reason?.stack || ev.reason || "Unhandled rejection"),
  });
});

(async () => {
  const startedAt = performance.now();
  try {
    await import(codeBlobUrl);
    self.postMessage({
      type: "result",
      runId,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    });
  } catch (err) {
    self.postMessage({
      type: "error",
      runId,
      payload: sanitizeStack(err?.stack || err?.message || err),
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    });
  }
})();
`;

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || typeof data.type !== "string") return;

    if (data.type === "stop") {
      if (!data.runId || data.runId === activeRunId) {
        terminateActiveWorker();
      }
      return;
    }

    if (data.type !== "run" || typeof data.runId !== "string") return;

    terminateActiveWorker();

    const runId = data.runId;
    activeRunId = runId;

    const codeBlob = new Blob([String(data.code || "")], {
      type: "text/javascript",
    });
    const codeBlobUrl = URL.createObjectURL(codeBlob);
    const workerBlob = new Blob([buildWorkerBootstrap(runId, codeBlobUrl)], {
      type: "text/javascript",
    });
    const workerBlobUrl = URL.createObjectURL(workerBlob);
    activeBlobUrls = [codeBlobUrl, workerBlobUrl];

    let worker;
    try {
      worker = new Worker(workerBlobUrl);
    } catch (err) {
      terminateActiveWorker();
      postToParent({
        type: "error",
        runId,
        payload: err?.message || String(err),
        durationMs: 1,
      });
      return;
    }

    activeWorker = worker;

    worker.addEventListener("message", (workerEvent) => {
      if (worker !== activeWorker) return;
      const msg = workerEvent.data;
      if (!msg || typeof msg.type !== "string") return;
      postToParent(msg);
      if (msg.type === "result" || msg.type === "error") {
        terminateActiveWorker();
      }
    });

    worker.addEventListener("error", (ev) => {
      if (worker !== activeWorker) return;
      const payload = String(ev?.message || "Sandbox worker error").replace(
        /blob:null\/[0-9a-f-]+/gi,
        "<sandbox>"
      );
      terminateActiveWorker();
      postToParent({
        type: "error",
        runId,
        payload,
      });
    });
  });

  postToParent({ type: "ready", runId: "init" });
})();
