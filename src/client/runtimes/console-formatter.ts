const BLOB_URL_REGEX = /blob:null\/[0-9a-f-]+/gi;

export function sanitizeSandboxStack(text: string): string {
  return text.replace(BLOB_URL_REGEX, "<sandbox>");
}

export function formatConsoleValue(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
  topLevel = true
): string {
  if (typeof value === "string") {
    return topLevel ? value : `'${value}'`;
  }
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "number") {
    return Object.is(value, -0) ? "-0" : String(value);
  }
  if (typeof value === "boolean") return String(value);
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "function") {
    return `[Function: ${value.name || "anonymous"}]`;
  }

  if (value instanceof Error) {
    const raw = value.stack || `${value.name}: ${value.message}`;
    return sanitizeSandboxStack(raw);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  }
  if (value instanceof RegExp) {
    return value.toString();
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[Circular]";
    }
    if (depth >= 4) {
      if (value instanceof Map) return `Map(${value.size}) { ... }`;
      if (value instanceof Set) return `Set(${value.size}) { ... }`;
      return Array.isArray(value) ? "[Array]" : "[Object]";
    }

    seen.add(value);
    try {
      if (value instanceof Map) {
        if (value.size === 0) return "Map(0) {}";
        const entries: string[] = [];
        for (const [k, v] of value.entries()) {
          entries.push(
            `${formatConsoleValue(k, depth + 1, seen, false)} => ${formatConsoleValue(v, depth + 1, seen, false)}`
          );
        }
        return `Map(${value.size}) { ${entries.join(", ")} }`;
      }

      if (value instanceof Set) {
        if (value.size === 0) return "Set(0) {}";
        const items: string[] = [];
        for (const item of value.values()) {
          items.push(formatConsoleValue(item, depth + 1, seen, false));
        }
        return `Set(${value.size}) { ${items.join(", ")} }`;
      }

      if (Array.isArray(value)) {
        const items = value.map((item) =>
          formatConsoleValue(item, depth + 1, seen, false)
        );
        return `[${items.join(", ")}]`;
      }

      const record = value as Record<string, unknown>;
      const keys = Object.keys(record);
      if (keys.length === 0) return "{}";
      const props = keys.map(
        (k) => `${k}: ${formatConsoleValue(record[k], depth + 1, seen, false)}`
      );
      return `{ ${props.join(", ")} }`;
    } finally {
      seen.delete(value);
    }
  }

  return String(value);
}

export function formatConsoleArgs(args: unknown[]): string {
  return args.map((arg) => formatConsoleValue(arg, 0, new WeakSet(), true)).join(" ");
}
