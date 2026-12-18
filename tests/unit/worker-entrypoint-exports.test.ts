import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isAllowedPartyOrigin } from "../../src/worker/security";

const ROOT = path.resolve(__dirname, "../..");

describe("Worker Entrypoint Exports & Origin Validation", () => {
  it("validates same-origin, loopback dev, missing origin, and rejects cross-origin/opaque origins", () => {
    expect(isAllowedPartyOrigin("https://wisproom.dev/parties/interview-room/abc", null)).toBe(true);
    expect(
      isAllowedPartyOrigin(
        "https://wisproom.dev/parties/interview-room/abc",
        "https://wisproom.dev"
      )
    ).toBe(true);
    expect(
      isAllowedPartyOrigin(
        "http://localhost:4173/parties/interview-room/abc",
        "http://127.0.0.1:4173"
      )
    ).toBe(true);
    expect(
      isAllowedPartyOrigin(
        "https://wisproom.dev/parties/interview-room/abc",
        "https://attacker.example"
      )
    ).toBe(false);
    expect(
      isAllowedPartyOrigin(
        "https://wisproom.dev/parties/interview-room/abc",
        "null"
      )
    ).toBe(false);
  });

  it("exports strictly InterviewRoom and default from src/worker/index.ts to satisfy workerd ctx.exports", () => {
    const source = fs.readFileSync(
      path.join(ROOT, "src/worker/index.ts"),
      "utf8"
    );

    expect(source).not.toMatch(/\bexport\s+(?:const|let|var|function|async\s+function|class|enum)\b/);
    const namedExports = Array.from(
      source.matchAll(/\bexport\s*\{([^}]+)\}/g)
    ).flatMap((m) =>
      m[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
    expect(namedExports).toEqual(["InterviewRoom"]);
    expect(source).toMatch(/\bexport\s+default\b/);
  });
});
