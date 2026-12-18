import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DATA_MAP } from "../../src/client/components/landing/explainer-data";
import { LegalView } from "../../src/client/components/LegalView";
import { LEGAL_CONFIG, parseLegalPath } from "../../src/shared/legal-config";

const ROOT = path.resolve(__dirname, "../..");

describe("Legal, Licensing & Data-Boundary Compliance", () => {
  it("generates complete third-party open-source notices including MPL-2.0 source pointer", () => {
    const noticesPath = path.join(ROOT, "public/THIRD-PARTY-NOTICES.txt");
    expect(fs.existsSync(noticesPath)).toBe(true);

    const stat = fs.statSync(noticesPath);
    expect(stat.size).toBeGreaterThan(20_000);

    const text = fs.readFileSync(noticesPath, "utf8");
    for (const required of [
      "Mozilla Public License Version 2.0",
      "https://github.com/pyodide/pyodide/releases/tag/",
      "Python Software Foundation",
      "PostgreSQL",
      "@electric-sql/pglite",
      "monaco-editor",
      "@astral-sh/ruff-wasm-web",
      "esbuild-wasm",
      "yjs",
    ]) {
      expect(text).toContain(required);
    }
  });

  it("accurately separates local code execution from synced run outputs in DATA_MAP", () => {
    const joined = DATA_MAP.map(
      (entry) => `${entry.item}: ${entry.lives} | ${entry.leaves}`
    ).join("\n");

    expect(joined).not.toMatch(/Program output[\s\S]*Never leaves your device/i);
    expect(
      DATA_MAP.some(
        (e) =>
          /Code execution/i.test(e.item) &&
          /browser sandbox/i.test(e.lives) &&
          /never executes on our servers/i.test(e.leaves)
      )
    ).toBe(true);
    expect(
      DATA_MAP.some(
        (e) =>
          /Run output/i.test(e.item) &&
          /Shared room document/i.test(e.lives) &&
          /Synced to peers/i.test(e.leaves)
      )
    ).toBe(true);
  });

  it("parses /terms and /privacy routes cleanly without matching rooms or landing", () => {
    expect(parseLegalPath("/terms")).toBe("terms");
    expect(parseLegalPath("/terms/")).toBe("terms");
    expect(parseLegalPath("/privacy")).toBe("privacy");
    expect(parseLegalPath("/privacy/")).toBe("privacy");
    expect(parseLegalPath("/")).toBeNull();
    expect(parseLegalPath("/r/abcdefghijklmnopqrstu")).toBeNull();
    expect(parseLegalPath("/unknown")).toBeNull();
  });

  it("renders Free V1 Terms of Service and Privacy Policy with required protections and optional Termly Hosted URL", () => {
    const noop = () => {};

    const termsHtml = renderToStaticMarkup(
      createElement(LegalView, {
        activeDoc: "terms",
        onSelectDoc: noop,
        onNavigateHome: noop,
      })
    );
    expect(termsHtml).toContain("Terms of Service");
    expect(termsHtml).toContain(
      `${LEGAL_CONFIG.roomInactivityTtlMinutes} minutes`
    );
    expect(termsHtml).toContain(`$${LEGAL_CONFIG.freeTierLiabilityCapUsd}.00 USD`);
    expect(termsHtml).toContain("Power AI for room");
    expect(termsHtml).toContain("Automated Employment Decision Tool");
    expect(termsHtml).toContain("successor corporate entity");
    expect(termsHtml).toContain("State of Utah");
    expect(termsHtml).toContain("Utah County, Utah");
    expect(termsHtml).toContain("District of Utah");
    expect(termsHtml).toContain("experimental technology demonstration");
    expect(termsHtml).toContain("Last Updated");
    expect(termsHtml).toContain("Privacy Policy");
    expect(termsHtml).toContain("provider account suspension");
    expect(termsHtml).toContain("General Provisions");
    expect(termsHtml).toContain("Severability");
    expect(termsHtml).toContain("Survival");
    expect(termsHtml).toContain("reasonable attorneys&#x27; fees");

    const privacyHtml = renderToStaticMarkup(
      createElement(LegalView, {
        activeDoc: "privacy",
        onSelectDoc: noop,
        onNavigateHome: noop,
        hostedUrls: {
          privacy: "https://app.termly.io/policy-viewer/policy.html?policyUUID=test-uuid",
        },
      })
    );
    expect(privacyHtml).toContain("Privacy Policy");
    expect(privacyHtml).toContain("zero tracking or preference cookies");
    expect(privacyHtml).toContain("Opt-In Tab Relay");
    expect(privacyHtml).toContain("Data Processing Agreements (DPAs)");
    expect(privacyHtml).toContain("Global Privacy Control (GPC)");
    expect(privacyHtml).toContain("supervisory authority");
    expect(privacyHtml).toContain("parent or legal guardian");
    expect(privacyHtml).toContain("scheduled for automatic deletion approximately");
    expect(privacyHtml).toContain("Cloudflare, Inc.");
    expect(privacyHtml).toContain("GDPR Article 11");
    expect(privacyHtml).toContain("Open Hosted Policy");
    expect(privacyHtml).toContain(
      "https://app.termly.io/policy-viewer/policy.html?policyUUID=test-uuid"
    );
  });
});
