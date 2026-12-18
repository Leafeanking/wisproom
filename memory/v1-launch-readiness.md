# v1 Preview Tech Demo — Launch Readiness Checklist

_Updated: 2026-12-18_

## 1. Completed Fixes, Documentation & Verification

### Documentation & Repo Hygiene
- [x] **CSP & Origin / Alarm Documentation** (`ARCHITECTURE.md`): Documented the `connect-src` allowlist + Local Endpoint Pinning model in Section 4, and documented edge `Origin` validation, connection/frame/lifetime caps, and 2-minute throttled alarm writes in Section 7.
- [x] **Durable Object TTL Alignment** (`AGENTS.md`): Updated stale 8-hour alarm wording to match the 30-minute inactivity `alarm()` and 12-hour maximum active session cap.
- [x] **Link Preview Metadata** (`index.html`): Added Open Graph (`og:type`, `og:site_name`, `og:title`, `og:description`, `og:image`) and Twitter (`twitter:card`, `twitter:title`, `twitter:description`) tags with zero inline scripts.
- [x] **Repo Cleanup** (`.gitignore`): Deleted untracked `debug.log` and added `debug.log` to `.gitignore`.

### Must-Fix Code & Security Hardening
- [x] **Empty / Expired `/r/<id>` Room Recovery** (`src/client/components/EmptyRoomTemplatePicker.tsx`, `src/client/components/RoomView.tsx`, `src/shared/contracts.ts`): Added `EmptyRoomTemplatePicker` (`TEST_IDS.emptyRoomPicker`, `TEST_IDS.emptyRoomSeedBtn`) when a synced room has 0 files and no `initialTemplate`, letting participants initialize any starter template safely via `ws.seedTemplate`.
- [x] **TS/JS Console Inner Blob Web Worker** (`public/sandbox/console.js`, `src/client/runtimes/ts-console/sandbox-runner.ts`): Moved user bundle execution off the iframe main thread into a `new Worker(..., { type: "module" })` inside the `null`-origin `sandbox="allow-scripts"` iframe, and added `{ type: "stop", runId }` worker termination in `cleanup()` so `while (true) {}` stops cleanly without locking the parent tab.
- [x] **Connection Status & Close-Reason UI** (`src/client/yjs/connection-status.ts`, `src/client/components/RoomView.tsx`, `src/shared/contracts.ts`): Added `deriveConnectionUiState`, header `TEST_IDS.connectionStatusBadge`, and `TEST_IDS.connectionAlertBanner` with retry/dismiss controls surfacing disconnects, `1013` (16-connection room cap), `1009` (512 KB frame limit), and `1000` (12-hour session expiration) while halting reconnect loops on full/expired rooms.
- [x] **Durable Object SQLite Alarm Throttling** (`src/worker/room-do.ts`, `src/shared/contracts.ts`): Throttled `scheduleInactivityAlarm(force)` with `ALARM_RESCHEDULE_THROTTLE_MS` (2 minutes) during active message traffic while preserving unconditional refreshes on `onConnect`, `onClose`, and active `onAlarm` checks, and resetting `lastAlarmScheduledAt` on `deleteAll()`.
- [x] **Edge `Origin` Guardrail & Telemetry Sampling Config** (`src/worker/index.ts`, `wrangler.jsonc`): Added `isAllowedPartyOrigin` in `onBeforeConnect`/`onBeforeRequest` to reject cross-origin and `"null"`-origin WebSocket/HTTP requests to `/parties/*` with HTTP `403`, and added explicit `head_sampling_rate: 1` fields in `wrangler.jsonc` observability/traces config.

### High-Value Polish & Performance
- [x] **Route-Level Code Splitting** (`src/client/App.tsx`): Lazy-loaded `RoomView` and `LegalView` via `React.lazy` + `<Suspense>`, cutting the landing JS entry chunk (`dist/client/assets/index-*.js`) from **4,246 kB (1,139 kB gzip)** down to **271.99 kB (85.73 kB gzip)**.
- [x] **Pyodide Wheel CDN Resolution** (`src/client/runtimes/python/pyodide-lock-url.ts`, `src/client/runtimes/python/pyodide.worker.ts`, `vite.config.ts`): Added `rewritePyodideLockfileUrls` (rewriting relative wheel filenames to `https://cdn.jsdelivr.net/pyodide/v<version>/full/...` in both dev middleware and `closeBundle` build output) and `collectWorkspacePythonImportsSource` so `loadPackagesFromImports` scans all `.py` workspace files.
- [x] **LCS Line Diff in Staged Diff Modal** (`src/client/yjs/staged-diff.ts`, `src/client/components/StagedDiffModal.tsx`): Added prefix/suffix-trimmed LCS `computeLineDiff` (with linear fallback for very large m*n middles) so inserting lines no longer shifts and highlights every trailing line.

### Verified Build & Automated Tests
- [x] **Worker Entrypoint `ctx.exports` Fix** (`src/worker/security.ts`, `src/worker/index.ts`): Moved `PARENT_CSP`, `SANDBOX_CSP`, `withSecurityHeaders`, and `isAllowedPartyOrigin` into `src/worker/security.ts` so `src/worker/index.ts` exports strictly `InterviewRoom` and `default` (required under `compatibility_date: "2026-04-24"` `enable_ctx_exports` for `vite preview` and production `workerd` startup).
- [x] **Chromium Classic Blob Worker Fix** (`public/sandbox/console.js`, `tests/unit/ts-sandbox-worker.test.ts`): Switched the inner sandbox Worker to a classic Blob Worker loading `codeBlobUrl` as an ES module via dynamic `import()` inside an async IIFE, resolving Chromium opaque-origin `ModuleScriptLoader` errors.
- [x] **Full Build (`npm run build`)**: `licenses:generate` + `tsc --noEmit` (0 errors) + `vite build` succeeded cleanly. Verified `dist/client/assets/pyodide/pyodide-lock.json` contains `https://cdn.jsdelivr.net/pyodide/` URLs.
- [x] **Unit Suite (`npm run test:unit`)**: **20/20 files, 67/67 tests passed**, including new suites:
  - `tests/unit/connection-status.test.ts` (6 tests)
  - `tests/unit/pyodide-lock-url.test.ts` (2 tests)
  - `tests/unit/room-ux-and-diff.test.ts` (5 tests)
  - `tests/unit/ts-sandbox-worker.test.ts` (2 tests)
- [x] **Worker Suite (`npm run test:worker`)**: **3/3 files, 10/10 tests passed**, including new `Origin` validation and alarm-throttling tests in `tests/worker/room-guardrails.test.ts`.
- [x] **Foundational Suite Immutability**: Confirmed zero edits made to `tests/foundational/**` during this pass (only the pre-existing 1-line `ws!.binaryType = "arraybuffer"` diff in `tests/foundational/worker/room-do.test.ts` remains in the working tree).

---

## 2. Remaining Operator Pre-Launch Steps

- [x] **Playwright E2E Suite (`npm run test:e2e`)**: Confirmed all **8/8** Chromium E2E tests pass locally.
- [ ] **Live browser smoke test on production build (`npm run preview` or preview deploy)**:
  - Verify PGlite runs cleanly under the production CSP (confirming upstream `@electric-sql/pglite` `eval` build warnings do not trigger runtime CSP violations).
  - Verify `while (true) {}` in the TS/JS console template stops cleanly via **Stop** and timeout without freezing the browser tab.
  - Verify `import numpy` in Python loads the wheel from jsDelivr cleanly.
- [ ] **Cloudflare Dashboard Guardrails**:
  - Configure a **WAF Rate Limiting rule** on `/parties/*` (per-IP WebSocket upgrade limit).
  - Set a **billing/usage alert** before posting the demo link publicly.
- [ ] **Legal Contact Verification**: Confirm `https://lofton.dev/` (used while `LEGAL_CONFIG.contactEmail` is `null` in `src/shared/legal-config.ts`) exposes an obvious abuse/privacy contact method, or set `contactEmail`.
- [ ] **Git Commit Review**: Review modified/untracked files before committing, and either formally approve or revert the pre-existing 1-line `ws!.binaryType = "arraybuffer"` change in `tests/foundational/worker/room-do.test.ts`.
