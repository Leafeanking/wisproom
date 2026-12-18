# Implementation Plan: Local-First BYOK Collaborative Interview IDE

## Current Checkpoint: Milestones 0 & 1 Complete (Committed Red-Phase Baseline)

Per your instructions, execution paused after **Milestone 0** and **Milestone 1** so you can inspect the governance rules, contracts, and the full immutable foundational test suite in its locked Red baseline commit before implementation begins in Milestone 2.

```mermaid
flowchart TD
    M0["Milestone 0: AGENTS.md Governance, Scaffolding & Public Contracts [DONE]"]
    M1["Milestone 1: Full Hardened Immutable Test Suite (Red Baseline) [DONE]"]
    M2["Milestone 2: Cloudflare Edge Worker, y-partyserver SQLite DO & 8h TTL [NEXT]"]
    M3["Milestone 3: Yjs fileId Workspace, Follow Mode, Staged Diff & Export"]
    M4["Milestone 4: RAM-Only BYOK Vault, SSE Adapters, Tab Relay & Agent Loop"]
    M5["Milestone 5: 4 Client Runtimes (Pyodide, esbuild, React Preview, PGlite) & Intel"]
    M6["Milestone 6: Collaborative Monaco UI Shell, Staged Diff UI & BYOK Controls"]
    M7["Milestone 7: Full Suite Green + Production Build Verification"]

    M0 --> M1
    M1 --> M2
    M1 --> M3
    M3 --> M4
    M3 --> M5
    M2 --> M6
    M4 --> M6
    M5 --> M6
    M6 --> M7
```

---

## Completed in Milestones 0 & 1

### 1. Immutable Test Governance (`AGENTS.md` & `tests/AGENTS.md`)
- [AGENTS.md](file:///c:/Users/Leafe/Workspace/codecollab/AGENTS.md) and [tests/AGENTS.md](file:///c:/Users/Leafe/Workspace/codecollab/tests/AGENTS.md) declare every file under `tests/foundational/**` strictly immutable.
- Agents are prohibited from editing, deleting, renaming, skipping (`.skip`/`.only`/`.todo`), excluding, or weakening any foundational test or mocking away real security boundaries.
- Any suspected foundational test defect triggers the mandatory **Foundational Test Change Request** protocol requiring explicit developer approval before any edit.

### 2. Toolchain, Configuration & Public Contracts
- Configured [package.json](file:///c:/Users/Leafe/Workspace/codecollab/package.json), [wrangler.jsonc](file:///c:/Users/Leafe/Workspace/codecollab/wrangler.jsonc), [vite.config.ts](file:///c:/Users/Leafe/Workspace/codecollab/vite.config.ts), [vitest.config.ts](file:///c:/Users/Leafe/Workspace/codecollab/vitest.config.ts), [vitest.worker.config.ts](file:///c:/Users/Leafe/Workspace/codecollab/vitest.worker.config.ts), [playwright.config.ts](file:///c:/Users/Leafe/Workspace/codecollab/playwright.config.ts), [tsconfig.json](file:///c:/Users/Leafe/Workspace/codecollab/tsconfig.json), [Dockerfile](file:///c:/Users/Leafe/Workspace/codecollab/Dockerfile) (`node:22-bookworm-slim`), and [public/_headers](file:///c:/Users/Leafe/Workspace/codecollab/public/_headers) (strict parent CSP with zero `'unsafe-inline'`/`'unsafe-eval'` in `script-src`, and deliberate omission of `COOP`/`COEP`).
- Generated [worker-configuration.d.ts](file:///c:/Users/Leafe/Workspace/codecollab/worker-configuration.d.ts) via `npx wrangler types`.
- Defined stable shared contracts in [contracts.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/shared/contracts.ts) and typed `NotImplementedError` stubs across `src/shared/`, `src/worker/`, and `src/client/`.

### 3. Hardened Immutable Foundational Test Suite (`tests/foundational/**`)
- **Static & Config Security Invariants:** [static-invariants.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/security/static-invariants.test.ts) (**6/6 GREEN**)
- **BYOK Vault & Endpoint Pinning:** [byok-vault.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/security/byok-vault.test.ts) (5 tests)
- **Yjs `fileId` CRDT & Throttled Streaming:** [workspace-crdt.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/yjs/workspace-crdt.test.ts) (4 tests)
- **Figma-Style Follow Mode:** [follow-mode.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/yjs/follow-mode.test.ts) (2 tests)
- **Staged Diff (`y-monaco`-Safe):** [staged-diff.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/ai/staged-diff.test.ts) (3 tests)
- **SSE Adapters, Scoped Agent & Tab Relay:** [providers-and-relay.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/ai/providers-and-relay.test.ts) (4 tests)
- **1-Click Client Export (Markdown & ZIP):** [client-export.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/export/client-export.test.ts) (1 test)
- **Runtime Security & Execution Contracts:** [runtime-contracts.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/runtimes/runtime-contracts.test.ts) (5 tests)
- **Cloudflare `workerd` Durable Object & 8h TTL:** [room-do.test.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/worker/room-do.test.ts) (3 tests)
- **Playwright Chromium Hardened E2E:** [hardened-browser.spec.ts](file:///c:/Users/Leafe/Workspace/codecollab/tests/foundational/e2e/hardened-browser.spec.ts) (4 specs)

---

## Remaining Implementation Roadmap (Milestones 2–7)

### Milestone 2: Cloudflare Edge Backend & Hibernating `y-partyserver` DO
- Implement `InterviewRoom extends YServer<Env>` in [room-do.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/worker/room-do.ts) with SQLite storage (`onLoad`/`onSave`/`onClose`), `static options = { hibernate: true }`, activity alarm refresh (`setAlarm(Date.now() + ROOM_TTL_MS)`), and idle `alarm()` calling `this.ctx.storage.deleteAll()` when no sockets are open.
- Implement Worker router in [index.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/worker/index.ts) via `routePartykitRequest` + `env.ASSETS.fetch(request)` + security headers, plus `generateRoomId` / `parseRoomPath` in [room-id.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/shared/room-id.ts).
- **Gate:** `npm run test:worker` green.

### Milestone 3: Yjs Workspace, Follow Mode, Staged Diff & Client Export
- Implement [doc-store.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/yjs/doc-store.ts), [follow-mode.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/yjs/follow-mode.ts), [staged-diff.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/yjs/staged-diff.ts), and [exporter.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/export/exporter.ts).
- **Gate:** `tests/foundational/yjs/**`, `staged-diff.test.ts`, and `client-export.test.ts` green.

### Milestone 4: RAM-Only BYOK Vault, SSE Providers, Tab Relay & Agent Loop
- Implement [key-vault.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/vault/key-vault.ts), [sse-parser.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/ai/sse-parser.ts), [providers.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/ai/providers.ts), [agent-loop.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/ai/agent-loop.ts), and [tab-relay.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/ai/tab-relay.ts).
- **Gate:** `byok-vault.test.ts` and `providers-and-relay.test.ts` green.

### Milestone 5: 4 Client Runtimes & Language Intelligence
- Implement [sandbox-protocol.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/runtimes/sandbox-protocol.ts), [bundler.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/runtimes/ts-console/bundler.ts), [standby-pool.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/runtimes/python/standby-pool.ts), [reset-strategy.ts](file:///c:/Users/Leafe/Workspace/codecollab/src/client/runtimes/postgres/reset-strategy.ts), real Web Workers (`pyodide.worker.ts`, `pglite.worker.ts`, `ruff-worker.ts`, `jedi-provider.ts`), `null`-origin sandbox runner (`sandbox-runner.ts`), and React preview builder (`preview-builder.ts`, `PreviewFrame.tsx`).
- **Gate:** `runtime-contracts.test.ts` green.

### Milestone 6: Collaborative Monaco IDE UI Shell
- Build `/` template landing + `/r/<21-char-nanoid>` collaborative IDE in [App.tsx](file:///c:/Users/Leafe/Workspace/codecollab/src/client/App.tsx) and `src/client/components/**` (`react-resizable-panels`, `monaco-editor` + `y-monaco` + `monaco-vim`, `react-markdown` AST AI chat, Staged Diff modal, BYOK Vault/Relay modal, Follow Mode presence/toolbar, Export menu).
- **Gate:** `npm run test:e2e` and `static-invariants.test.ts` green.

### Milestone 7: Full Verification & Build
- Run `npm run test:all && npm run cf-typegen && npm run build` and confirm `git diff tests/foundational/` is empty.
