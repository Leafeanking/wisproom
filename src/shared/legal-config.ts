export type LegalDocId = "terms" | "privacy";

export function parseLegalPath(pathname: string): LegalDocId | null {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/terms") return "terms";
  if (normalized === "/privacy") return "privacy";
  return null;
}

/**
 * Central legal metadata for WispRoom (Free V1 Experimental Tech Demo).
 *
 * Update these fields before deploying publicly:
 * - `contactEmail`: Optional dedicated legal/abuse email alias (e.g., via Cloudflare Email Routing); leave `null` to link to `contactUrl` instead.
 * - `contactUrl`: Operator contact website URL (shown when `contactEmail` is `null`).
 * - `termlyHostedPrivacyUrl`: Paste your Termly Hosted Policy URL
 *   (e.g., "https://app.termly.io/policy-viewer/policy.html?policyUUID=...")
 *   once generated. Do NOT embed Termly's external JS snippet or embed frame,
 *   because WispRoom enforces a strict CSP (`script-src 'self' 'wasm-unsafe-eval'`)
 *   to protect users' RAM-only BYOK API keys.
 */
export const LEGAL_CONFIG = {
  productName: "WispRoom",
  operatorName: "Lofton Harmon (operating WispRoom)",
  contactEmail: null as string | null,
  contactUrl: "https://lofton.dev/",
  governingLawState: "State of Utah",
  exclusiveVenueCourts:
    "the state courts located in Utah County, Utah, and the federal courts for the District of Utah",
  effectiveDate: "December 18, 2026",
  lastUpdatedDate: "December 18, 2026",
  roomInactivityTtlMinutes: 30,
  maxRoomDurationHours: 12,
  freeTierLiabilityCapUsd: 50,
  minimumAgeYears: 16,
  termlyHostedPrivacyUrl: null as string | null,
  termlyHostedTermsUrl: null as string | null,
} as const;
