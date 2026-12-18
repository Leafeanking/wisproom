# Architecture Specification: Local-First BYOK Collaborative Interview IDE

## 1. Overview & Product Philosophy

A local-first, zero-auth, BYOK AI-agent-enabled collaborative coding system built for technical interviews. Every compute-heavy responsibility—IDE rendering, static analysis, code execution, and LLM inference—runs inside the participants' browsers, while a paper-thin Cloudflare edge layer handles only static SPA delivery and conflict-free CRDT state synchronization.

### Core Design Principles

- **Equal-Participant Rooms (Zero Auth, Zero Hidden State):** Anyone with the unguessable room URL shares identical permissions and sees the exact same shared state. There are no user accounts, login flows, interviewer-only secret tokens, or hidden test runners.
- **WebSocket CRDT Sync (Not WebRTC P2P):** All state synchronization flows over WebSockets through a single-room Cloudflare Durable Object (`y-partyserver`), guaranteeing instant late-join hydration, reliable NAT traversal, and deterministic document merging without peer-to-peer connection fragility.
- **Zero Server Code Execution:** Candidate and interviewer code executes 100% client-side inside isolated Web Workers and `null`-origin sandboxed `<iframe>` environments. No user code ever runs on your backend.
- **Zero Server API Key Exposure (RAM-Only BYOK):** Bring-Your-Own-Key (BYOK) credentials live strictly inside an unexported JavaScript module closure in the key-holder's browser RAM. Keys never touch Cloudflare, never enter Yjs state, and are wiped immediately on page refresh or tab close.
- **Near-$0 Operating Cost:** Cloudflare Workers Static Assets serves the SPA bundle at zero per-request compute cost for static files, while hibernating SQLite-backed Durable Objects incur costs only during active collaboration and auto-destruct after **30 minutes** of inactivity.

---

## 2. System Architecture & Core Stack

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                           BROWSER (Client Side)                              │
│                                                                              │
│  ┌──────────────────────┐    ┌───────────────────────┐    ┌───────────────┐  │
│  │  Monaco Editor       │◄──►│   Yjs Shared State    │◄──►│ RAM-Only Key  │  │
│  │  • y-monaco / Vim    │    │   • Y.Doc (filesMeta, │    │ Vault & BYOK  │  │
│  │  • TS/JS Worker      │    │     Y.Text(fileId),   │    │ Agent Loop    │  │
│  │  • ruff-wasm + Jedi  │    │     executionLog,     │    │ (Raw fetch    │  │
│  │  • Staged Diff UI    │    │     aiMessages,       │    │  SSE + Tools) │  │
│  └──────────┬───────────┘    │     proposedEdits)    │    └───────┬───────┘  │
│             │                │   • Awareness (cursors,            │          │
│             │                │     Follow Mode, live │            │          │
│             │                │     AI stream chunks) │            │ Direct   │
│             │                └───────────┬───────────┘            │ fetch()  │
│             │                            │                        │ (Pinned  │
│  ┌──────────▼────────────────────────────▼───────────┐            │ Local    │
│  │          Sandboxed Execution Runtimes             │            │ Endpoint)│
│  │  • Python: Pyodide Web Worker + Virtual FS        │            ▼          │
│  │  • TS/JS Console: esbuild-wasm → null-origin      │     [OpenAI /         │
│  │    <iframe sandbox="allow-scripts"> Blob Worker   │      OpenRouter /     │
│  │  • React/HTML/CSS: esbuild-wasm + esm.sh →        │      Gemini /         │
│  │    null-origin <iframe sandbox="allow-scripts">   │      Anthropic /      │
│  │  • PostgreSQL: @electric-sql/pglite Web Worker    │      Local Ollama]    │
│  └───────────────────────────────────────────────────┘                       │
│                                          │                                   │
│  ┌───────────────────────────────────────┴───────────┐                       │
│  │  1-Click Client Export (Markdown / ZIP bundle)    │                       │
│  └───────────────────────────────────────────────────┘                       │
└──────────────────────────────────────────┼───────────────────────────────────┘
                                           │ WebSocket (Yjs CRDT + Awareness)
                                           ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                       CLOUDFLARE EDGE (Thin Backend)                         │
│                                                                              │
│  • Workers Static Assets: Hosts React + Vite SPA with strict CSP headers     │
│  • Durable Objects + y-partyserver: 1 hibernating SQLite DO per /r/<nanoid>  │
│  • 30-Min TTL: alarm() wipes DO storage via deleteAll() after 30m inactivity │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Core Stack & Libraries

| Layer | Recommended Libraries | Role |
| :--- | :--- | :--- |
| **Frontend Shell** | `react`, `vite`, `tailwindcss`, `@cloudflare/vite-plugin` | Pure client SPA with single-port local `workerd` + Vite HMR and Workers Static Assets deployment |
| **Workspace Layout & UI** | `react-resizable-panels`, `react-markdown` | VS Code-style resizable split panes; AST-based Markdown rendering (zero `innerHTML` / `dangerouslySetInnerHTML`) |
| **Code Editor** | `monaco-editor`, `y-monaco`, `monaco-vim` | Full VS Code editor engine, collaborative CRDT bindings, Diff UI, dark mode, Vim keybindings |
| **Language Intelligence** | Built-in Monaco TS/JS worker, `@astral-sh/ruff-wasm-web`, Pyodide `jedi` | Multi-file TS/JS type checking + sub-5ms Python diagnostics + Python autocomplete/hover without LSP shim conflicts |
| **Real-Time Sync** | `yjs`, `partyserver`, `y-partyserver`, `partysocket` | Conflict-free multi-file editing, Follow Mode awareness, and hibernating WebSocket rooms on Cloudflare DOs |
| **v1 Execution Runtimes** | `pyodide`, `esbuild-wasm`, `@electric-sql/pglite` | Lazy-loaded client-side Python, TS/JS console, React/HTML/CSS live preview (`esm.sh`), and PostgreSQL |
| **BYOK AI Harness** | Native browser `fetch()` + SSE parser | Streaming OpenAI-compatible (OpenAI, OpenRouter, Gemini, Ollama) & native Anthropic Messages API with tool calling |
| **Export** | Client-side Markdown formatter / `jszip` (or `fflate`) | 1-click download of workspace files, execution outputs, and AI chat transcript before the 30-minute room wipe |

---

## 3. Yjs Data Model, Multi-File Workspace & Follow Mode

### Immutable `fileId` Keying

File paths are mutable metadata; CRDT text buffers must never be keyed by file path. Every file is assigned an immutable UUID (`fileId`) at creation:

- `filesMeta` (`Y.Map<fileId, FileMeta>`): Stores `{ id: string, path: string, language: string, createdAt: number }`. Renaming a file or moving it across folders updates `path` in `filesMeta` while leaving its underlying CRDT text buffer untouched—preserving live `y-monaco` cursors and `Y.UndoManager` stacks.
- `ydoc.getText(fileId)` (`Y.Text`): Holds the live UTF-16 source text for each file, bound directly to a `monaco.editor.ITextModel` via `y-monaco`.

### Persistent `Y.Doc` vs. Ephemeral `Awareness`

Separating durable document state from high-frequency ephemeral presence keeps the Durable Object's SQLite storage compact and preserves WebSocket hibernation:

| Channel | Key / Field | Structure & Purpose |
| :--- | :--- | :--- |
| **`Y.Doc`** | `roomMeta: Y.Map` | Active runtime template (`python`, `ts-console`, `react-preview`, `postgres`), entrypoint `fileId`, and room creation metadata |
| **`Y.Doc`** | `filesMeta: Y.Map` | Virtual file tree entries keyed by immutable `fileId` |
| **`Y.Doc`** | `ydoc.getText(fileId)` | Collaborative source code per file |
| **`Y.Doc`** | `executionLog: Y.Array` | Ordered Run results (`stdout`, `stderr`, exit status, duration, and structured PostgreSQL `{ columns, rows }`) |
| **`Y.Doc`** | `aiMessages: Y.Array` | Committed chat prompts, relay claim state (`pending` → `claimed` → `complete`), tool traces, and finalized assistant replies |
| **`Y.Doc`** | `proposedEdits: Y.Map` | Staged AI file diffs (`{ editId, fileId, baseSnapshotHash, proposedContent, summary, status }`) awaiting human Accept/Reject |
| **`Awareness`** | `user` | `{ name, color, clientId }` for cursor labels and file-tree presence dots |
| **`Awareness`** | `viewport` | `{ activeFileId, selection, scrollTopLine, isDriving }` powering presence badges and Follow Mode |
| **`Awareness`** | `aiRelay` | `{ relayEnabled, remainingRequests }` beacon letting keyless participants see when tab-relayed AI is active |
| **`Awareness`** | `aiStream` | **Throttled (~80–100ms)** ephemeral streaming LLM token preview for in-flight responses |

> **Why AI Streaming Uses `Awareness` Instead of `Y.Text`:**
> Appending 50–100 tokens/sec directly into a `Y.Text` or `Y.Array` generates thousands of CRDT struct tombstones and wakes the Durable Object up to 80 times per second, defeating WebSocket hibernation and inflating DO request billing. Streaming chunks broadcast ephemerally over `Awareness` (~10 updates/sec) and commit to `aiMessages` in a **single** `Y.Array` write upon completion.

### Figma-Style Follow Mode

Interviews need the interviewee to drive while interviewers inspect context or jump in to highlight/fix syntax without fighting over tabs:

- **Presence Indicators:** Colored avatar dots appear next to each file in the tree showing which file every participant is currently viewing.
- **1-Click Follow:** Any participant can click a user's avatar/Follow toggle to lock onto their `Awareness.viewport` (`activeFileId` + `scrollTopLine`).
- **Auto-Detach on Interaction:** If a follower clicks a different file tab, scrolls manually, or clicks into the editor to fix syntax, Follow Mode detaches gracefully without yanking the driver's viewport. Re-engaging Follow snaps back to the driver's active file and line.

---

## 4. Zero-Leak BYOK Key Vault & Browser-Tab Relay

Because the API key is the single most sensitive asset in the system, BYOK support is governed by **four non-negotiable browser security boundaries**. If any of these boundaries is violated, the BYOK feature must not be enabled.

### The 4 Non-Negotiable Security Boundaries

1. **Private Module Closure Vault (RAM-Only, Zero Persistence):**
   - The raw API key lives strictly inside an unexported closure variable inside a dedicated module (e.g., `let secretVault: { key: string; provider: ProviderId; baseUrl: string; model: string } | null = null`).
   - It is **never** written to `localStorage`, `sessionStorage`, `IndexedDB`, cookies, URL parameters, `Y.Doc`, `Awareness`, or React component state / `window` globals.
   - Any page refresh, navigation, or tab close immediately zeroes the key and requires re-entry.
2. **Local Endpoint Pinning (Anti-Exfiltration Rule):**
   - `provider`, `baseUrl`, and `model` are captured locally when the user enters their key and stored inside the private closure vault.
   - The relay handler **must never** read `baseUrl` or target headers from shared Yjs state (`Y.Doc` or `Awareness`). Otherwise, a malicious peer in the room could mutate a synced `baseUrl` to `https://attacker.example/v1` and trick the key-holder's tab into sending `Authorization: Bearer <key>` to an attacker-controlled server.
3. **Strict Parent `Content-Security-Policy` (CSP) & Zero Raw HTML:**
   - Workers Static Assets serves the SPA with strict CSP headers:
     - `default-src 'self'`
     - `script-src 'self' 'wasm-unsafe-eval'` (no `'unsafe-inline'`, no `'unsafe-eval'`)
     - `connect-src 'self' wss: https://api.openai.com https://openrouter.ai https://api.anthropic.com https://generativelanguage.googleapis.com http://localhost:11434 http://127.0.0.1:11434 https://cdn.jsdelivr.net https://esm.sh https: http://localhost:* http://127.0.0.1:*` — explicitly lists the built-in AI providers, Pyodide/ESM CDNs (`https://cdn.jsdelivr.net`, `https://esm.sh`), plus `https:` and loopback HTTP (`http://localhost:*`, `http://127.0.0.1:*`) so user-configured `"custom"` OpenAI-compatible HTTPS and local loopback servers work directly from the browser. Outbound credential safety is enforced via **Local Endpoint Pinning** in `key-vault.ts` (built-in providers pinned to exact origins; custom/local endpoints pinned strictly to the locally entered origin + base path, never read from shared `Y.Doc` or `Awareness`).
   - All shared text—AI responses, tool outputs, and code execution logs—must render through `react-markdown` AST components or plain text nodes. `dangerouslySetInnerHTML` and raw HTML injection are banned across the parent origin.
4. **Origin & Thread Isolation:**
   - Untrusted JS/TS/React execution runs inside `<iframe sandbox="allow-scripts">` (*without* `allow-same-origin`), forcing an opaque `null` origin so browser C++ memory/DOM isolation prevents executed code from reading the parent window or touching the key closure.
   - Pyodide and PGlite execute in separate-thread Web Workers that never receive the key vault.
   - The AI agent's system prompt and tool definitions never have access to the API key or arbitrary HTTP `fetch` tools.

### Provider Adapters (Raw `fetch` SSE)

Rather than bundling heavyweight SDKs (`openai` with `dangerouslyAllowBrowser: true`), the client uses a lightweight, unified `fetch()` + `ReadableStream` SSE adapter supporting:

- **OpenAI-Compatible Endpoints (`/v1/chat/completions`):** OpenAI, OpenRouter, Google Gemini's OpenAI compatibility endpoint, and local Ollama (`http://localhost:11434/v1/chat/completions`).
- **Native Anthropic Messages API:** `https://api.anthropic.com/v1/messages` with header `anthropic-dangerous-direct-browser-access: true`.

> **Local Ollama CORS & Mixed-Content Watch-Out:**
> Ollama rejects browser cross-origin requests unless started with `OLLAMA_ORIGINS=*` (or the app's origin). Additionally, while local `http://localhost` development works across all browsers, connecting from a production `https://` origin to `http://localhost:11434` is blocked as mixed content by Safari and Brave (Chrome/Edge/Firefox allow loopback HTTP).

### Opt-In Browser-Tab Relay Flow

When only the interviewer holds an API key, they can optionally power AI requests for the room without sharing or exposing the credential:

1. **Opt-In & Guardrails:** The key-holder enables **"Power AI for room"** with a local request/turn cap (e.g., max 15 prompts, max 6 tool iterations per prompt) and an instant **Stop / Revoke Relay** kill switch in their local UI. Their `Awareness.aiRelay` state advertises `{ relayEnabled: true, remainingRequests }`.
2. **Request Queueing:** A keyless participant submits a prompt, appending `{ id, authorClientId, prompt, status: 'pending', createdAt }` to `aiMessages`.
3. **Single-Tab Claim:** The active relay tab claims the entry inside a Yjs transaction (`status: 'claimed'`, `claimedBy: localClientId`) and decrements its local request budget.
4. **Local Execution & Streaming:** The relay tab executes the LLM request + tool loop locally against its pinned endpoint, broadcasts throttled token previews via `Awareness.aiStream`, and commits the finalized message (plus any staged `proposedEdits`) back to `aiMessages`.

---

## 5. AI Agent Tool Loop & Staged Diff UI (`y-monaco` Safe)

### Tool Surface & Autonomy Policy

The BYOK agent loop exposes three tightly scoped workspace tools:

1. `read_file(path)` — **Auto-allowed.** Reads current `Y.Text` content from the virtual file tree.
2. `run_code(optionalDraftOverrides)` — **Auto-allowed.** Runs the active runtime worker (Pyodide / `esbuild-wasm` sandbox / PGlite) using current workspace files (optionally overlaid with in-memory candidate edits) and returns `stdout`/`stderr`/query tables to the agent.
3. `edit_file(path, updatedContent, summary)` — **Staged for human review.** Never mutates `Y.Text` directly.

### Avoiding `y-monaco` Desyncs During Diff Review

Swapping a live collaborative `y-monaco` editor into Monaco's two-model `DiffEditor` breaks remote cursor bindings if a participant types while reviewing a diff. Instead:

- `edit_file` writes a proposed patch record into `proposedEdits` (`Y.Map`) and opens a dedicated **Staged Diff Preview** pane/modal comparing a frozen read-only snapshot against `proposedContent` (or live `Y.Text` vs. `proposedContent`).
- On **1-Click Accept**, the client verifies whether `Y.Text` changed since the proposal was generated (rebasing or warning on conflict), computes a minimal line/character diff, and applies targeted `insert`/`delete` operations inside a single `ydoc.transact()`. Live `y-monaco` cursors and undo history remain completely intact.

---

## 6. Client-Side Execution Runtimes & Language Intelligence (v1)

Every runtime loads **lazily inside a dedicated Web Worker or sandboxed iframe** only when its template is active, keeping initial page load fast.

### 1. Python (`Pyodide` Web Worker)

- **Multi-File Execution:** Before each run, the worker syncs all files from `filesMeta` + `Y.Text` into Emscripten's in-memory `pyodide.FS` under `/workspace/...` and adds `/workspace` to `sys.path`, enabling standard multi-file imports (`from utils.parser import parse`).
- **Package Loading:** Automatically detects and loads pure-Python/Pyodide wheels via `pyodide.loadPackagesFromImports(code)` before execution.
- **Hard Timeout & Warm Standby:** Enforces a strict execution timeout via `worker.terminate()` to kill infinite loops. To eliminate the multi-second WASM cold-start penalty after a forced termination, the client lazily warms a fresh standby Pyodide worker in the background.
- **Deliberate Omission of `COOP`/`COEP`:** The app does *not* enforce `Cross-Origin-Opener-Policy: same-origin` / `Cross-Origin-Embedder-Policy: credentialless` for `SharedArrayBuffer` interrupts, because `COEP` breaks external assets and `esm.sh` module loading inside preview iframes across browsers (especially Safari).

### 2. TypeScript & JavaScript Console Scripts

- **Virtual-FS Bundling:** `esbuild-wasm` (~20ms build) resolves local relative imports directly from the Yjs virtual file tree via an in-memory plugin, and rewrites bare npm specifiers (e.g., `lodash`, `zod`) to `https://esm.sh/<pkg>` URLs.
- **Null-Origin Execution:** The compiled ES module bundle runs inside a hidden `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) that spawns an internal Blob Web Worker.
- **Why Not `quickjs-emscripten` in v1:** A `null`-origin Worker delivers full V8 speed, native `async`/`await`, `setTimeout`, `crypto`, `fetch`, and `esm.sh` npm imports—APIs candidates routinely expect in JS/TS interviews—while preserving hard `worker.terminate()` timeouts and strict origin isolation from the parent tab's RAM key vault.

### 3. React / HTML / CSS Live Preview

- **Pipeline:** Uses the same `esbuild-wasm` virtual-FS bundler + `esm.sh` dependency resolution (React 19 / Tailwind CDN or bundled CSS) to compile multi-file JSX/TSX components into an executable browser bundle.
- **Sandboxed Rendering:** Injects the bundle via `srcdoc` into a visible `<iframe sandbox="allow-scripts">`. A small injected shim forwards `console.log`/`warn`/`error` and uncaught runtime errors via schema-validated `window.postMessage` (origin-checked as `'null'` and source-checked against the preview `iframe.contentWindow`) into the shared `executionLog`.

### 4. PostgreSQL (`@electric-sql/pglite` Web Worker)

- **Deterministic Reset-Per-Run (`schema.sql` → `query.sql`):**
  - Every SQL room separates DDL/seed data (`schema.sql`) from the candidate's active query (`query.sql`).
  - On every Run, the PGlite worker ensures the database matches the current `schema.sql` (caching a clean binary snapshot or wrapping `query.sql` in a `BEGIN; ... ROLLBACK;` / snapshot restore when `schema.sql` is unchanged, yielding **<10ms resets**).
  - **Why Deterministic Reset:** Because execution happens locally in whichever participant clicked Run, stateful `psql`-style mutations would cause split-brain divergence between browsers, corrupt seed rows on `UPDATE`/`DELETE` tests, and confuse late joiners. Deterministic reset guarantees identical results across all tabs and lets the AI agent reason accurately from `schema.sql` alone.
- **Synced Structured Output:** Query rows, column headers, affected row counts, and execution timings serialize into `executionLog` so all participants see identical formatted tables.

### 5. Language Intelligence Stack

- **TS / JS / JSX / TSX:** Monaco's built-in TypeScript language service (`monaco.languages.typescript.typescriptDefaults`), kept synchronized with all virtual-FS models via `monaco.editor.createModel(..., Uri.parse('file:///workspace/' + path))` so cross-file imports and React props autocomplete natively.
- **Python (`ruff-wasm` + Pyodide `jedi`):**
  - `@astral-sh/ruff-wasm-web` provides sub-5ms syntax errors, unused imports, and undefined-variable squiggles via `monaco.editor.setModelMarkers`.
  - A background Pyodide worker running `jedi` powers Monaco's `registerCompletionItemProvider` and `registerHoverProvider` with cross-file and installed-package awareness.
  - **Why Not `monaco-pyright-lsp`:** `monaco-pyright-lsp` / `monaco-languageclient` depends on `@codingame/monaco-vscode-api` shims that frequently conflict with vanilla `monaco-editor` + `y-monaco` in Vite and bloat the client payload with 10MB+ of Pyright/typeshed bundles.

---

## 7. Cloudflare Edge Backend, 30-Minute TTL & Local / Docker Development

### Room Lifecycle & Durable Objects

- **Room Addressing:** Rooms live at `/r/<21-char-nanoid>` (126 bits of entropy—unguessable without a centralized room index or database).
- **Hibernating `y-partyserver` DO:** Each room maps deterministically (`getByName(roomId)`) to one SQLite-backed Durable Object (`new_sqlite_classes` in `wrangler.jsonc` migrations). Cloudflare WebSocket Hibernation keeps memory billing at zero while participants pause to talk or think.
- **30-Minute Inactivity Auto-Wipe & Production Guardrails:** Connections, saves, and room activity schedule `this.ctx.storage.setAlarm(Date.now() + 30 * 60 * 1000)`—throttled in memory (`ALARM_RESCHEDULE_THROTTLE_MS = 2 minutes`) during active WebSocket message traffic to prevent per-keystroke SQLite storage write amplification, with unconditional refreshes on `onConnect` and `onClose`. When `alarm()` fires with no active WebSockets (or after `MAX_ROOM_LIFETIME_MS = 12 hours` closes lingering sockets with code `1000`), the Durable Object calls `this.ctx.storage.deleteAll()` and resets cleanly—leaving zero lingering candidate code on your infrastructure. Edge routing also validates same-origin `Origin` headers on `/parties/*` (`403` on cross-origin/opaque origins), enforces `MAX_ROOM_CONNECTIONS = 16` (`1013`), and caps `MAX_WS_FRAME_BYTES = 512 KB` (`1009`).
- **1-Click Client Export:** A header button compiles the entire room state straight from local `Y.Doc` memory into a downloadable **Markdown report** or **ZIP archive** containing:
  1. All virtual workspace files preserving directory structure,
  2. Latest execution outputs / formatted PostgreSQL result tables, and
  3. Full AI chat & staged-diff transcript.
- **Wrangler Baseline Rules:** Configure a current `compatibility_date`, enable both `observability.enabled: true` and `observability.traces.enabled: true` in `wrangler.jsonc`, and regenerate types with `wrangler types` whenever bindings change.

### Local `workerd` Emulation & Docker Setup

- **100% Parity Local Development:** Using `@cloudflare/vite-plugin` with `wrangler`, `npm run dev` runs **`workerd`** (Cloudflare's actual open-source C++ Worker runtime) locally in the same process as Vite HMR:
  - SQLite-backed Durable Objects, WebSocket hibernation, and `alarm()` timers run completely offline with local persistence in `.wrangler/state/`.
  - Local requests, DO SQLite tables, and traces can be inspected at `/cdn-cgi/local/explorer`.
  - No `if (isLocal)` mock servers or alternate sync backends are required.
- **Docker Requirement (`glibc`, Never Alpine):** Any local dev or CI test container running `workerd` **must** use a Debian/Ubuntu base image (e.g., `node:22-bookworm-slim`). `workerd` binaries are compiled against `glibc` (`x86_64` / `arm64`) and fail on Alpine (`node:alpine` / `musl`).

---

## 8. Threat Model Matrix & Phased Roadmap

### Threat Model Summary

| Attack / Failure Vector | Mitigation in This Architecture |
| :--- | :--- |
| **Malicious code in editor steals BYOK key** | JS/React executes inside `null`-origin `<iframe sandbox="allow-scripts">` (no `allow-same-origin`); Python/SQL run in separate-thread Workers with zero key access; key lives only in an unexported parent closure. |
| **Malicious peer mutates AI `baseUrl` in Yjs to steal relayed key** | **Local Endpoint Pinning:** `provider`, `baseUrl`, and `model` are locked inside the key-holder's local vault at entry time and never read from `Y.Doc` or `Awareness`. |
| **XSS via AI response or stdout steals key** | Strict parent CSP (`script-src 'self' 'wasm-unsafe-eval'`, explicit `connect-src` allowlist) + `react-markdown` AST rendering (zero `dangerouslySetInnerHTML`). |
| **Accidental key persistence after interview** | Strictly RAM-only module closure—no `sessionStorage`, `localStorage`, or `IndexedDB`; F5 or tab close wipes the key immediately. |
| **Runaway relayed AI loop burns credits** | Local request budget + max-tool-iterations cap + 1-click Stop/Kill switch enforced locally in the relaying tab. |
| **PGlite split-brain across browsers** | Deterministic `schema.sql` → `query.sql` execution with fast snapshot/rollback reset (<10ms) ensures identical DB state for everyone. |
| **AI streaming saturates DO & bloats Yjs** | Tokens stream ephemerally via throttled `Awareness` (~80–100ms); only the final completed message writes to `Y.Array`. |
| **Concurrent typing collides with AI Diff** | `edit_file` stages diffs in `proposedEdits`; 1-click Accept patches `Y.Text` inside a single `ydoc.transact()`, keeping `y-monaco` cursors intact. |

### Phased Roadmap

- **Phase 1 (v1 Launch Scope — This Spec):**
  - React + Vite + Tailwind + `@cloudflare/vite-plugin` + `y-partyserver` DO with 30-minute TTL + 1-click client Export.
  - Multi-file Monaco workspace (`fileId`-keyed Yjs) + Figma-style Follow Mode.
  - Core 4 runtimes: Python (`Pyodide`), TS/JS console (`esbuild-wasm` + `null`-origin Worker), React/HTML/CSS live preview (`esbuild-wasm` + `esm.sh`), PostgreSQL (`@electric-sql/pglite`).
  - `ruff-wasm` + Pyodide `jedi` Python intelligence + built-in Monaco TS/JS intelligence.
  - RAM-only BYOK agent (`read_file`, `run_code`, staged `edit_file` diff UI) + opt-in Browser-Tab Relay.
- **Phase 2 (Drop-In Lazy WASM Runtimes):**
  - Zero-initial-bundle-cost Web Worker runtimes loaded on demand: DuckDB (`@duckdb/duckdb-wasm` for CSV/Parquet data interviews), SQLite (`@sqlite.org/sqlite-wasm`), Lua (`wasmoon`), Ruby (`@ruby/4.0-wasm-wasi`), PHP (`@php-wasm/web`), and R (`webR`).
  - Optional `quickjs-emscripten` "Strict Offline Sandbox" mode for air-gapped algorithmic JS/TS rounds.
- **Phase 3 (Heavyweight Toolchains / Optional Server Tier):**
  - Client-side Clang/LLVM WASM (C/C++), Go (`wasip1/wasm` or `Yaegi`), or Java (`CheerpJ`, noting commercial licensing if monetized), or an opt-in paid ephemeral container tier for Rust (`rustc`) and C# (`.NET`).
