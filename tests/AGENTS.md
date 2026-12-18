# Foundational Tests — Immutability Notice

This directory contains the **immutable foundational test suite** under `tests/foundational/**`.

## Hard Rules

- **DO NOT** edit, delete, rename, skip (`.skip`/`.todo`), or weaken any test under `tests/foundational/**`.
- **DO NOT** exclude foundational test files from `vitest.config.ts`, `vitest.worker.config.ts`, or `playwright.config.ts`.
- **DO NOT** replace real `workerd`, `null`-origin iframe sandbox, CSP, or closure vault assertions with mocks or test-only bypasses.
- The canonical 17-file manifest is enforced by `tests/foundational/security/immutable-suite-manifest.test.ts` and listed in [../AGENTS.md](../AGENTS.md).

## Required Escalation Flow

If you believe a foundational test genuinely contains a bug or contradicts `ARCHITECTURE.md`:

1. **STOP** immediately without modifying any file in `tests/foundational/**`.
2. Report to the developer:
   - Exact file path, test name, and line numbers.
   - Failing output and proof that production code satisfies `ARCHITECTURE.md`.
   - Exact proposed diff and security/invariant impact analysis.
3. Wait for explicit developer approval before changing the test.

See the root [AGENTS.md](../AGENTS.md) for the full governance and architectural rules.
