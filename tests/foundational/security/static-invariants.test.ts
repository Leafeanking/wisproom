import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");

function collectFiles(dir: string, exts: Set<string>): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source: string): string {
  // Remove block comments and line comments (best-effort static scan; preserves string literals)
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

function stripJsoncComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("Architectural & Security Static Invariants", () => {
  const srcFiles = collectFiles(
    path.join(ROOT, "src"),
    new Set([".ts", ".tsx", ".js", ".jsx"])
  );

  it("bans raw HTML injection and dynamic code evaluation across src/", () => {
    expect(srcFiles.length).toBeGreaterThan(0);

    const forbiddenPatterns = [
      { name: "dangerouslySetInnerHTML", regex: /\bdangerouslySetInnerHTML\b/ },
      { name: ".innerHTML", regex: /\.innerHTML\b/ },
      { name: ".outerHTML", regex: /\.outerHTML\b/ },
      { name: "document.write", regex: /\bdocument\.write\b/ },
      { name: "insertAdjacentHTML", regex: /\.insertAdjacentHTML\b/ },
      { name: "eval()", regex: /\beval\s*\(/ },
      { name: "new Function()", regex: /\bnew\s+Function\s*\(/ },
    ];

    for (const file of srcFiles) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      for (const pattern of forbiddenPatterns) {
        expect(
          pattern.regex.test(code),
          `Forbidden ${pattern.name} found in ${path.relative(ROOT, file)}`
        ).toBe(false);
      }
    }
  });

  it("bans browser storage persistence APIs in BYOK vault and AI modules", () => {
    const sensitiveFiles = [
      ...collectFiles(
        path.join(ROOT, "src/client/vault"),
        new Set([".ts", ".tsx", ".js", ".jsx"])
      ),
      ...collectFiles(
        path.join(ROOT, "src/client/ai"),
        new Set([".ts", ".tsx", ".js", ".jsx"])
      ),
    ];
    expect(sensitiveFiles.length).toBeGreaterThan(0);

    const storagePatterns = [
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bindexedDB\b/,
      /\bdocument\.cookie\b/,
    ];

    for (const file of sensitiveFiles) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      for (const regex of storagePatterns) {
        expect(
          regex.test(code),
          `Forbidden storage API ${regex} found in ${path.relative(ROOT, file)}`
        ).toBe(false);
      }
    }
  });

  it("enforces sandbox='allow-scripts' WITHOUT allow-same-origin on all iframes", () => {
    for (const file of srcFiles) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      expect(
        /\ballow-same-origin\b/.test(code),
        `Forbidden allow-same-origin found in ${path.relative(ROOT, file)}`
      ).toBe(false);

      if (/<iframe\b/.test(code) || /createElement\(["']iframe["']\)/.test(code)) {
        expect(
          /allow-scripts/.test(code),
          `Iframe in ${path.relative(ROOT, file)} must specify sandbox="allow-scripts"`
        ).toBe(true);
      }
    }
  });

  it("enforces strict parent CSP and deliberate omission of COOP/COEP in public/_headers", () => {
    const headersPath = path.join(ROOT, "public/_headers");
    expect(fs.existsSync(headersPath)).toBe(true);
    const headers = fs.readFileSync(headersPath, "utf8");

    expect(headers).toMatch(/Content-Security-Policy:/i);
    expect(headers).toContain("default-src 'self'");
    expect(headers).toMatch(/script-src[^;]*'self'/);
    expect(headers).toMatch(/script-src[^;]*'wasm-unsafe-eval'/);

    const scriptSrcMatch = headers.match(/script-src\s+([^;\r\n]+)/);
    expect(scriptSrcMatch).not.toBeNull();
    const scriptSrc = scriptSrcMatch![1];
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");

    const connectSrcMatch = headers.match(/connect-src\s+([^;\r\n]+)/);
    expect(connectSrcMatch).not.toBeNull();
    const connectSrc = connectSrcMatch![1];
    for (const origin of [
      "'self'",
      "wss:",
      "https://api.openai.com",
      "https://openrouter.ai",
      "https://api.anthropic.com",
      "https://generativelanguage.googleapis.com",
      "http://localhost:11434",
      "http://127.0.0.1:11434",
    ]) {
      expect(connectSrc).toContain(origin);
    }

    // Deliberate omission per ARCHITECTURE.md Section 6.1
    expect(headers).not.toMatch(/Cross-Origin-Opener-Policy/i);
    expect(headers).not.toMatch(/Cross-Origin-Embedder-Policy/i);
  });

  it("configures SQLite Durable Objects, observability logs+traces, and SPA routing in wrangler.jsonc", () => {
    const wranglerPath = path.join(ROOT, "wrangler.jsonc");
    expect(fs.existsSync(wranglerPath)).toBe(true);
    const raw = fs.readFileSync(wranglerPath, "utf8");
    const cfg = JSON.parse(stripJsoncComments(raw)) as {
      compatibility_date: string;
      assets?: { not_found_handling?: string };
      durable_objects?: { bindings?: Array<{ name: string; class_name: string }> };
      migrations?: Array<{ new_sqlite_classes?: string[] }>;
      observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
    };

    expect(cfg.compatibility_date >= "2026-01-01").toBe(true);
    expect(cfg.assets?.not_found_handling).toBe("single-page-application");
    expect(
      cfg.durable_objects?.bindings?.some((b) => b.class_name === "InterviewRoom")
    ).toBe(true);
    expect(
      cfg.migrations?.some((m) => m.new_sqlite_classes?.includes("InterviewRoom"))
    ).toBe(true);
    expect(cfg.observability?.enabled).toBe(true);
    expect(cfg.observability?.traces?.enabled).toBe(true);
  });

  it("uses a Debian/Ubuntu glibc base image in Dockerfile (never Alpine/musl)", () => {
    const dockerfilePath = path.join(ROOT, "Dockerfile");
    expect(fs.existsSync(dockerfilePath)).toBe(true);
    const dockerfile = fs
      .readFileSync(dockerfilePath, "utf8")
      .replace(/^\s*#.*$/gm, "");

    expect(dockerfile).not.toMatch(/alpine/i);
    expect(dockerfile).not.toMatch(/musl/i);
    expect(dockerfile).toMatch(/^FROM\s+node:[^\s]*(bookworm|bullseye|ubuntu)/im);
  });
});
