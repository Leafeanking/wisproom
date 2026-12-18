import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");

const EXPECTED_IMMUTABLE_FOUNDATIONAL_FILES = [
  "tests/foundational/ai/byok-guardrails-and-history.test.ts",
  "tests/foundational/ai/providers-and-relay.test.ts",
  "tests/foundational/ai/staged-diff.test.ts",
  "tests/foundational/ai/tab-relay-lifecycle.test.ts",
  "tests/foundational/e2e/hardened-browser.spec.ts",
  "tests/foundational/e2e/interview-user-flows.spec.ts",
  "tests/foundational/export/client-export.test.ts",
  "tests/foundational/runtimes/console-serializer.test.ts",
  "tests/foundational/runtimes/runtime-contracts.test.ts",
  "tests/foundational/security/byok-vault.test.ts",
  "tests/foundational/security/immutable-suite-manifest.test.ts",
  "tests/foundational/security/static-invariants.test.ts",
  "tests/foundational/worker/awareness-cleanup.test.ts",
  "tests/foundational/worker/room-do.test.ts",
  "tests/foundational/yjs/file-tree-validation.test.ts",
  "tests/foundational/yjs/follow-mode.test.ts",
  "tests/foundational/yjs/workspace-crdt.test.ts",
] as const;

describe("Immutable Foundational Suite Manifest & Runner Coverage", () => {
  it("contains all 17 immutable foundational test files with zero skipped, focused, or todo tests", () => {
    const forbiddenTestModifiers =
      /\b(?:it|test|describe)\s*\.\s*(?:skip|only|todo)\b/;

    for (const relPath of EXPECTED_IMMUTABLE_FOUNDATIONAL_FILES) {
      const fullPath = path.join(ROOT, relPath);
      expect(fs.existsSync(fullPath), `Missing immutable test: ${relPath}`).toBe(
        true
      );
      const source = fs.readFileSync(fullPath, "utf8");
      expect(source.trim().length, `Empty immutable test: ${relPath}`).toBeGreaterThan(
        0
      );
      expect(
        forbiddenTestModifiers.test(source),
        `Forbidden .skip/.only/.todo modifier found in ${relPath}`
      ).toBe(false);
    }
  });

  it("includes every foundational category across Vitest and Playwright configs with zero exclusions", () => {
    const vitestUnit = fs.readFileSync(path.join(ROOT, "vitest.config.ts"), "utf8");
    const vitestWorker = fs.readFileSync(
      path.join(ROOT, "vitest.worker.config.ts"),
      "utf8"
    );
    const playwrightCfg = fs.readFileSync(
      path.join(ROOT, "playwright.config.ts"),
      "utf8"
    );

    for (const cfg of [vitestUnit, vitestWorker, playwrightCfg]) {
      expect(cfg).not.toMatch(/\bexclude\s*:/);
    }

    for (const pattern of [
      "tests/foundational/security/**/*.test.ts",
      "tests/foundational/yjs/**/*.test.ts",
      "tests/foundational/ai/**/*.test.ts",
      "tests/foundational/export/**/*.test.ts",
      "tests/foundational/runtimes/**/*.test.ts",
    ]) {
      expect(vitestUnit).toContain(pattern);
    }

    expect(vitestWorker).toContain("tests/foundational/worker/**/*.test.ts");
    expect(playwrightCfg).toContain("./tests/foundational/e2e");
  });
});
