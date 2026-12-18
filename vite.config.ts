import fs from "node:fs";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { rewritePyodideLockfileUrls } from "./src/client/runtimes/python/pyodide-lock-url.ts";

const PARENT_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; frame-src 'self' blob: data:; connect-src 'self' wss: https://api.openai.com https://openrouter.ai https://api.anthropic.com https://generativelanguage.googleapis.com http://localhost:11434 http://127.0.0.1:11434 https://cdn.jsdelivr.net https://esm.sh https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const SANDBOX_CSP =
  "default-src 'self' blob: data: https://esm.sh; script-src 'self' 'wasm-unsafe-eval' blob: https://esm.sh; style-src 'self' 'unsafe-inline' blob: https://esm.sh; img-src 'self' data: blob: https:; font-src 'self' data: https:; worker-src 'self' blob:; connect-src 'self' https://esm.sh; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";

const PYODIDE_FILES = [
  "pyodide.mjs",
  "pyodide.asm.js",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
];

function getMimeType(filePath: string): string {
  if (filePath.endsWith(".wasm")) return "application/wasm";
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) {
    return "application/javascript; charset=utf-8";
  }
  if (filePath.endsWith(".json")) return "application/json; charset=utf-8";
  if (filePath.endsWith(".zip")) return "application/zip";
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  return "application/octet-stream";
}

function wispRoomPlugin(): Plugin {
  let resolvedConfig: ResolvedConfig | null = null;
  const pyodideSrcDir = path.resolve(import.meta.dirname, "node_modules/pyodide");

  return {
    name: "wisproom-csp-and-pyodide",
    configResolved(config) {
      resolvedConfig = config;
    },
    configureServer(server) {
      // Pre-middleware sets strict CSP headers (without COOP/COEP) and serves local Pyodide assets
      server.middlewares.use((req, res, next) => {
        const urlPath = (req.url ?? "/").split("?")[0];

        if (urlPath === "/@react-refresh-preamble") {
          res.setHeader(
            "Content-Type",
            "application/javascript; charset=utf-8"
          );
          res.end(
            `import { injectIntoGlobalHook } from "/@react-refresh";\ninjectIntoGlobalHook(window);\nwindow.$RefreshReg$ = () => {};\nwindow.$RefreshSig$ = () => (type) => type;\n`
          );
          return;
        }

        if (urlPath.startsWith("/assets/pyodide/")) {
          const rel = path.basename(urlPath);
          const candidate = path.join(pyodideSrcDir, rel);
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            res.setHeader("Content-Type", getMimeType(candidate));
            res.setHeader("X-Content-Type-Options", "nosniff");
            if (rel === "pyodide-lock.json") {
              const rewritten = rewritePyodideLockfileUrls(
                fs.readFileSync(candidate, "utf8")
              );
              res.end(rewritten);
              return;
            }
            fs.createReadStream(candidate).pipe(res);
            return;
          }
        }

        const isSandbox = urlPath.startsWith("/sandbox/");
        res.setHeader(
          "Content-Security-Policy",
          isSandbox ? SANDBOX_CSP : PARENT_CSP
        );
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "no-referrer");
        next();
      });
    },
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // Externalize @vitejs/plugin-react's inline Fast Refresh preamble so script-src 'self' works without 'unsafe-inline'
        return html.replace(
          /<script type="module">\s*import \{ injectIntoGlobalHook \} from "\/@react-refresh";[\s\S]*?<\/script>/m,
          '<script type="module" src="/@react-refresh-preamble"></script>'
        );
      },
    },
    closeBundle() {
      if (!resolvedConfig || resolvedConfig.command !== "build") return;
      if (resolvedConfig.build.ssr) return;
      const outDir = path.resolve(
        resolvedConfig.root,
        resolvedConfig.build.outDir,
        "assets/pyodide"
      );
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of PYODIDE_FILES) {
        const src = path.join(pyodideSrcDir, file);
        if (fs.existsSync(src)) {
          if (file === "pyodide-lock.json") {
            const rewritten = rewritePyodideLockfileUrls(
              fs.readFileSync(src, "utf8")
            );
            fs.writeFileSync(path.join(outDir, file), rewritten, "utf8");
          } else {
            fs.copyFileSync(src, path.join(outDir, file));
          }
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare({
      viteEnvironment: { name: "worker" },
    }),
    wispRoomPlugin(),
  ],
  optimizeDeps: {
    exclude: ["@electric-sql/pglite", "@astral-sh/ruff-wasm-web"],
  },
});
