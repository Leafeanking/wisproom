(() => {
  const postToParent = (message) => {
    window.parent.postMessage(message, "*");
  };

  const sanitizeStack = (text) =>
    String(text || "").replace(/blob:null\/[0-9a-f-]+/gi, "<sandbox>");

  const formatValue = (value, depth = 0, seen = new WeakSet(), topLevel = true) => {
    if (typeof value === "string") return topLevel ? value : `'${value}'`;
    if (value === null) return "null";
    if (value === undefined) return "undefined";
    if (typeof value === "number") return Object.is(value, -0) ? "-0" : String(value);
    if (typeof value === "boolean") return String(value);
    if (typeof value === "bigint") return `${value}n`;
    if (typeof value === "symbol") return value.toString();
    if (typeof value === "function") return `[Function: ${value.name || "anonymous"}]`;
    if (value instanceof Error) return sanitizeStack(value.stack || `${value.name}: ${value.message}`);
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
    if (value instanceof RegExp) return value.toString();

    if (typeof value === "object") {
      if (seen.has(value)) return "[Circular]";
      if (depth >= 4) {
        if (value instanceof Map) return `Map(${value.size}) { ... }`;
        if (value instanceof Set) return `Set(${value.size}) { ... }`;
        return Array.isArray(value) ? "[Array]" : "[Object]";
      }
      seen.add(value);
      try {
        if (value instanceof Map) {
          if (value.size === 0) return "Map(0) {}";
          const entries = [];
          for (const [k, v] of value.entries()) {
            entries.push(`${formatValue(k, depth + 1, seen, false)} => ${formatValue(v, depth + 1, seen, false)}`);
          }
          return `Map(${value.size}) { ${entries.join(", ")} }`;
        }
        if (value instanceof Set) {
          if (value.size === 0) return "Set(0) {}";
          const items = [];
          for (const item of value.values()) {
            items.push(formatValue(item, depth + 1, seen, false));
          }
          return `Set(${value.size}) { ${items.join(", ")} }`;
        }
        if (Array.isArray(value)) {
          return `[${value.map((item) => formatValue(item, depth + 1, seen, false)).join(", ")}]`;
        }
        const keys = Object.keys(value);
        if (keys.length === 0) return "{}";
        return `{ ${keys.map((k) => `${k}: ${formatValue(value[k], depth + 1, seen, false)}`).join(", ")} }`;
      } finally {
        seen.delete(value);
      }
    }
    return String(value);
  };

  const formatArg = (arg) => formatValue(arg, 0, new WeakSet(), true);

  let currentRunId = "preview-init";
  let activeStyleEl = null;

  const emitLine = (type, args) => {
    postToParent({
      type,
      runId: currentRunId,
      payload: args.map(formatArg).join(" ") + "\n",
    });
  };

  const origLog = console.log.bind(console);
  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);

  console.log = (...args) => {
    origLog(...args);
    emitLine("stdout", args);
  };
  console.warn = (...args) => {
    origWarn(...args);
    emitLine("stderr", args);
  };
  console.error = (...args) => {
    origError(...args);
    emitLine("stderr", args);
  };

  window.addEventListener("error", (ev) => {
    postToParent({
      type: "error",
      runId: currentRunId,
      payload: sanitizeStack(ev.error?.stack || ev.message || "Preview runtime error"),
    });
  });

  window.addEventListener("unhandledrejection", (ev) => {
    postToParent({
      type: "error",
      runId: currentRunId,
      payload: sanitizeStack(ev.reason?.stack || ev.reason || "Unhandled promise rejection"),
    });
  });

  window.addEventListener("message", async (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.type !== "render" || typeof data.runId !== "string") {
      return;
    }

    currentRunId = data.runId;
    const startedAt = performance.now();

    if (activeStyleEl) {
      activeStyleEl.remove();
      activeStyleEl = null;
    }
    if (typeof data.css === "string" && data.css.length > 0) {
      activeStyleEl = document.createElement("style");
      activeStyleEl.textContent = data.css;
      document.head.appendChild(activeStyleEl);
    }

    const rootEl = document.getElementById("root");
    if (rootEl) {
      const freshRoot = document.createElement("div");
      freshRoot.id = "root";
      rootEl.replaceWith(freshRoot);
    }

    const blob = new Blob([String(data.code || "")], {
      type: "text/javascript",
    });
    const blobUrl = URL.createObjectURL(blob);

    try {
      await import(blobUrl);
      postToParent({
        type: "result",
        runId: currentRunId,
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      });
    } catch (err) {
      postToParent({
        type: "error",
        runId: currentRunId,
        payload: sanitizeStack(err?.stack || err?.message || err),
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      });
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  });

  postToParent({ type: "ready", runId: "preview-init" });
})();
