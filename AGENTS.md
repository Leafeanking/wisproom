# Repository Agent Instructions

This repository implements the **Local-First BYOK Collaborative Interview IDE** specified in [ARCHITECTURE.md](./ARCHITECTURE.md).

---

## 1. Foundational Test Suite Immutability Policy (`tests/foundational/**`)

Every file under `tests/foundational/**` is **foundational, security-critical, and strictly immutable**. These tests encode the non-negotiable architectural contracts, CRDT invariants, Cloudflare Durable Object lifecycle, client-side runtime isolation, and threat-model mitigations of this system.

### Forbidden Actions (Zero Exceptions Without Prior Written Developer Approval)

Agents working in this repository **MUST NEVER**:

1. **Modify, delete, rename, move, or reformat** any file under `tests/foundational/**`.
2. **Weaken assertions**, broaden regexes, loosen timeouts/caps, widen CSP directives, or downgrade security expectations to make a test pass.
3. **Bypass or silence** foundational tests using `.skip`, `.only`, `.todo`, conditional `if` guards, `vitest`/`playwright` config `exclude` patterns, or test-mode backdoors in production code.
4. **Mock or stub out real security boundaries** that a foundational test explicitly exercises (e.g., `workerd` Durable Object storage/alarms, `null`-origin `<iframe sandbox="allow-scripts">` isolation, strict CSP headers, or the RAM-only closure key vault).

---

## 2. Mandatory Developer Approval Escalation Protocol

If you encounter a failure that you genuinely believe is caused by a defect in a foundational test or a contradiction with `ARCHITECTURE.md`, you **MUST STOP** immediately before touching any file in `tests/foundational/**` and present a structured **Foundational Test Change Request** to the developer containing:

1. **Test Location:** Exact file path, `describe`/`it` block name, and line numbers.
2. **Observed Failure & Evidence:** Full failing assertion output and concrete evidence proving the implementation complies with `ARCHITECTURE.md` while the test expectation itself is defective.
3. **Proposed Minimal Diff:** Exact lines proposed to change, along with an analysis proving no architectural invariant or threat-model mitigation is weakened.
4. **Approval Gate:** Explicit pause waiting for written developer sign-off before applying any modification.

---

## 3. Architectural Non-Negotiables (`ARCHITECTURE.md`)

- **Equal-Participant Zero-Auth Rooms:** Rooms live at `/r/<21-char-nanoid>` with identical permissions and zero hidden interviewer-only state.
- **Immutable `fileId` Keying in `Y.Doc`:** Files are keyed by immutable UUID `fileId` in `filesMeta` and `ydoc.getText(fileId)`, never by mutable file paths.
- **Ephemeral AI Streaming (`Awareness` Only):** Streaming LLM tokens broadcast via throttled `Awareness.aiStream` (~80–100ms) with zero `Y.Doc` writes during streaming, committing to `aiMessages` (`Y.Array`) in a single write on completion.
- **4 Non-Negotiable BYOK Security Boundaries:**
  1. **Private Module Closure Vault (RAM-Only):** Raw API key lives strictly in an unexported closure variable; never persisted to `localStorage`, `sessionStorage`, `IndexedDB`, cookies, URLs, `Y.Doc`, `Awareness`, React state, or `window` globals.
  2. **Local Endpoint Pinning (Anti-Exfiltration):** `provider`, `baseUrl`, and `model` are pinned locally in the closure vault and **never** read from shared `Y.Doc` or `Awareness`.
  3. **Strict Parent CSP & Zero Raw HTML:** `script-src 'self' 'wasm-unsafe-eval'` (no `'unsafe-inline'`, no `'unsafe-eval'`), explicit `connect-src` allowlist, and `react-markdown` AST rendering with zero `dangerouslySetInnerHTML`, `.innerHTML`, `eval`, or `new Function`.
  4. **Origin & Thread Isolation:** JS/TS/React execution runs inside `<iframe sandbox="allow-scripts">` (never `allow-same-origin`); Pyodide and PGlite run in Web Workers without vault access; `COOP`/`COEP` headers are deliberately omitted.
- **Deterministic PostgreSQL Reset:** `schema.sql` → `query.sql` resets cleanly per run (<10ms snapshot/rollback).
- **Hibernating SQLite Durable Object (`InterviewRoom`):** Uses `y-partyserver` (`new_sqlite_classes`) with an 8-hour inactivity `alarm()` calling `this.ctx.storage.deleteAll()` when idle.
- **Docker `glibc` Requirement:** Any container running `workerd` must use a Debian/Ubuntu base (`node:22-bookworm-slim`), never Alpine (`musl`).
