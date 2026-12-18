import type { MouseEvent, ReactNode } from "react";
import { ArrowLeft, ExternalLink, FileText, Scale, ShieldCheck } from "lucide-react";
import { LEGAL_CONFIG, type LegalDocId } from "../../shared/legal-config";
import { WispRoomLogo } from "./WispRoomLogo";

interface LegalViewProps {
  activeDoc: LegalDocId;
  onSelectDoc: (doc: LegalDocId) => void;
  onNavigateHome: () => void;
  hostedUrls?: {
    terms?: string | null;
    privacy?: string | null;
  };
}

interface SectionProps {
  number: string;
  title: string;
  children: ReactNode;
}

function LegalSection({ number, title, children }: SectionProps) {
  return (
    <section className="space-y-3 pt-6 border-t border-white/[0.06] first:pt-0 first:border-t-0">
      <h2 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-white">
        <span className="font-mono text-xs text-[#00CDBE] mr-2">{number}</span>
        {title}
      </h2>
      <div className="space-y-3 text-sm leading-[1.7] text-slate-300">
        {children}
      </div>
    </section>
  );
}

function ContactLink() {
  if (LEGAL_CONFIG.contactEmail) {
    return (
      <a
        href={`mailto:${LEGAL_CONFIG.contactEmail}`}
        className="text-[#00CDBE] hover:underline"
      >
        {LEGAL_CONFIG.contactEmail}
      </a>
    );
  }
  return (
    <a
      href={LEGAL_CONFIG.contactUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#00CDBE] hover:underline"
    >
      {LEGAL_CONFIG.contactUrl}
    </a>
  );
}

interface PrivacyInventoryRow {
  category: string;
  collected: string;
  storageAndRecipients: string;
  retention: string;
}

const PRIVACY_INVENTORY: PrivacyInventoryRow[] = [
  {
    category: "Cookies, Analytics & Browser Storage",
    collected:
      "WispRoom application code sets zero tracking or preference cookies, loads zero third-party analytics pixels, and runs PGlite, Pyodide, and Monaco in memory without writing workspace data to browser persistent storage or browser databases (standard browser HTTP asset caching excluded). Cloudflare's edge network may set strictly necessary security cookies only if triggered by DDoS or bot-mitigation challenges.",
    storageAndRecipients:
      "No tracking data collected; edge security cookies (if any) are handled strictly by Cloudflare, Inc. for bot/DDoS protection.",
    retention: "None for WispRoom app code; short-lived session security only if Cloudflare triggers a challenge.",
  },
  {
    category: "Shared Room Document (Yjs CRDT)",
    collected:
      "Virtual workspace files and paths, code execution stdout/stderr outputs, PostgreSQL result tables, committed AI chat prompts/replies/tool traces, and staged code diffs.",
    storageAndRecipients:
      "Broadcast over WebSocket to every participant holding the /r/<id> room link and temporarily persisted in an isolated Cloudflare Durable Object SQLite store.",
    retention: `Scheduled for automatic deletion approximately ${LEGAL_CONFIG.roomInactivityTtlMinutes} minutes after all active WebSocket connections close (${LEGAL_CONFIG.maxRoomDurationHours}-hour maximum active session cap), subject to normal infrastructure caching, logging, or storage garbage-collection delays.`,
  },
  {
    category: "Ephemeral Presence (Awareness)",
    collected:
      "Session display label (default Peer-XXXX or user-edited name), cursor selections, active file/scroll line, Follow Mode state, relay budget counter, and live streaming AI token chunks.",
    storageAndRecipients:
      "Relayed in-memory between active room peers over WebSocket. Never written to Durable Object SQLite.",
    retention: "Session-only; cleared immediately on disconnect or tab close.",
  },
  {
    category: "BYOK API Keys & AI Requests",
    collected:
      "Your API key, selected provider, model ID, pinned endpoint URL, and workspace context included in prompts.",
    storageAndRecipients:
      "In our client code, your raw API key and the outbound HTTPS request from the key-holder's browser to the selected AI provider (e.g., OpenAI, Anthropic, Google Gemini, OpenRouter, local Ollama, or custom URL) never touch or pass through WispRoom or Cloudflare servers. However, when Opt-In Tab Relay ('Power AI for room') is used—or when AI chat prompts, streamed token previews, tool traces, and staged diffs are shared in a room—those prompts and AI responses transit the room's Cloudflare WebSocket relay and temporary Durable Object SQLite sync state like other collaborative workspace edits.",
    retention:
      "Cleared from our client memory closure on page refresh, tab close, or Clear Vault (subject to your browser and OS memory lifecycle). Once transmitted, governed by your AI provider's privacy policy; shared chat history follows the room's scheduled ~30-minute idle deletion.",
  },
  {
    category: "Client-Initiated Package CDN Requests",
    collected:
      "Browser IP address, User-Agent, and requested package names when running TS/JS/React imports or Python packages.",
    storageAndRecipients:
      "Sent directly from your browser to esm.sh (JS/React npm packages) or cdn.jsdelivr.net (Pyodide Python wheels). Referrer headers are suppressed (no-referrer) so your room URL is not leaked.",
    retention: "Governed by the respective CDN operator's log policies.",
  },
  {
    category: "Cloudflare Edge & Observability Logs",
    collected:
      "Client IP address, TLS/HTTP/WebSocket connection metadata, Ray ID, approximate region/ASN, and request paths (/r/<id>, /parties/interview-room/<id>).",
    storageAndRecipients:
      "Processed by Cloudflare, Inc. (Workers Static Assets, Durable Objects, DDoS protection, and Workers Observability diagnostics).",
    retention:
      "Short-lived operational/security log retention per Cloudflare infrastructure defaults.",
  },
];

function TermsContent({
  onSelectDoc,
}: {
  onSelectDoc: (doc: LegalDocId) => void;
}) {
  const handlePrivacyClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (
      e.button === 0 &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey
    ) {
      e.preventDefault();
      onSelectDoc("privacy");
    }
  };

  return (
    <div className="space-y-6">
      <LegalSection
        number="01"
        title="Acceptance, Privacy Policy & Changes to Terms"
      >
        <p>
          By creating, joining, or using a {LEGAL_CONFIG.productName} room or
          website (the &ldquo;Service&rdquo;), operated by{" "}
          {LEGAL_CONFIG.operatorName} (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or
          &ldquo;our&rdquo;), you agree to these Terms of Service and our{" "}
          <a
            href="/privacy"
            onClick={handlePrivacyClick}
            className="text-[#00CDBE] hover:underline"
          >
            Privacy Policy
          </a>
          , which is incorporated by reference. If you are accessing the Service on
          behalf of a company or hiring team, you represent that you have authority
          to bind that organization.
        </p>
        <p>
          You must be at least {LEGAL_CONFIG.minimumAgeYears} years old (or the age
          of digital consent in your jurisdiction, if higher) to use the Service.
        </p>
        <p>
          <strong>Changes to Terms:</strong> We may update these Terms from time to
          time (including for new features, corporate entity assignments, or future
          paid tiers) by posting a revised version with an updated &ldquo;Last
          Updated&rdquo; date. Your continued use of the Service after the revised
          effective date constitutes acceptance of the updated Terms.
        </p>
      </LegalSection>

      <LegalSection
        number="02"
        title="Experimental Tech Demo, Free V1 Scope & Session Limits"
      >
        <p>
          Version 1 of {LEGAL_CONFIG.productName} is an{" "}
          <strong>
            experimental technology demonstration provided free of charge for
            evaluation and testing
          </strong>
          , without user accounts, paid plans, or service-level commitments. We do
          not guarantee uninterrupted uptime, WebSocket availability, or data
          retention.
        </p>
        <p>
          To protect service stability and infrastructure budgets, we may enforce
          rate limits, per-room connection caps, WebSocket frame-size limits, and
          maximum session durations (currently up to{" "}
          {LEGAL_CONFIG.maxRoomDurationHours} hours per room), disconnect idle or
          long-running rooms, or modify, suspend, or discontinue any part of the
          Service at any time without notice or liability.
        </p>
      </LegalSection>

      <LegalSection
        number="03"
        title="Bearer-Link Rooms, URL Leakage Risks & Prohibited Data"
      >
        <p>
          Rooms live at unauthenticated 21-character capability URLs (
          <code>/r/&lt;id&gt;</code>). Anyone who possesses a room link shares{" "}
          <strong>
            identical read, write, code execution, AI prompt, and export
            permissions
          </strong>
          . There are no hidden interviewer-only states or server-side access
          controls.
        </p>
        <p>
          Because capability URLs can leak through browser history, corporate
          proxies, screen shares, clipboard utilities, or chat logs, you are solely
          responsible for controlling how room links are distributed and assume all
          risks of URL exposure through your own sharing channels, devices, or
          networks. You must not enter production secrets, live credentials,
          regulated health data (HIPAA/PHI), payment card data (PCI-DSS),
          government-classified material, or third-party confidential information
          you lack authorization to share.
        </p>
      </LegalSection>

      <LegalSection
        number="04"
        title="Ephemeral Room Lifecycle, Scheduled Deletion & Export Duty"
      >
        <p>
          {LEGAL_CONFIG.productName} is a transient collaborative scratchpad, not
          an archival repository. Room state synced through Cloudflare Durable
          Object storage is{" "}
          <strong>
            scheduled for automatic deletion approximately{" "}
            {LEGAL_CONFIG.roomInactivityTtlMinutes} minutes after all active
            WebSocket connections disconnect
          </strong>{" "}
          (and subject to a maximum active session duration of{" "}
          {LEGAL_CONFIG.maxRoomDurationHours} hours, after which lingering
          connections may be closed and room state purged), subject to normal
          infrastructure caching, operational logging, or storage garbage-collection
          delays.
        </p>
        <p>
          You are solely responsible for downloading your workspace via the
          in-browser Markdown or ZIP export tools before closing your session. We
          maintain no backup copies and accept no liability for lost code, outputs,
          or transcripts.
        </p>
      </LegalSection>

      <LegalSection
        number="05"
        title="Bring-Your-Own-Key (BYOK) AI & Opt-In Room Tab Relay Risks"
      >
        <p>
          AI assistance is optional and strictly Bring-Your-Own-Key. In our client
          code, your raw API key is held solely inside an unexported JavaScript
          closure in your browser tab&apos;s RAM, is not written by{" "}
          {LEGAL_CONFIG.productName} to browser persistent storage, and is not sent
          to or proxied through {LEGAL_CONFIG.productName} servers (subject to your
          own browser, OS memory management, extensions, and chosen provider
          endpoint). Your use of OpenAI, Anthropic, Google Gemini, OpenRouter,
          local Ollama, or any custom endpoint is governed exclusively by your
          separate agreement with that provider.
        </p>
        <p>
          <strong>Opt-In Tab Relay (&ldquo;Power AI for room&rdquo;):</strong> If
          you enable Tab Relay, you expressly authorize other participants in that
          room to submit untrusted prompts that your browser tab executes under your
          API credentials against your pinned AI endpoint—including workspace tool
          calls (<code>read_file</code>, <code>run_code</code>, and staged{" "}
          <code>edit_file</code> proposals)—up to your configured request budget
          until you disable Relay or close the tab. This exposes your key to prompt
          injection, rapid quota drain, or policy-violating prompts from peers. You
          assume full responsibility for{" "}
          <strong>
            all API charges, quota consumption, rate-limiting, and provider account
            suspension or termination
          </strong>
          . AI-generated code and suggestions may be inaccurate or insecure and must
          be reviewed by a human before use.
        </p>
      </LegalSection>

      <LegalSection
        number="06"
        title="Neutral Interview Tool — Not an Automated Employment Decision Tool"
      >
        <p>
          {LEGAL_CONFIG.productName} provides a neutral collaborative editor and
          client-side sandbox. It does <strong>not</strong> evaluate, grade, rank,
          screen, score, or make hiring recommendations about job candidates, and is
          not an Automated Employment Decision Tool (AEDT) or psychometric
          assessment system.
        </p>
        <p>
          Employers, recruiters, and interviewers using the Service remain solely
          responsible for compliance with all applicable employment,
          anti-discrimination, workplace-privacy, candidate-notice, and
          AI-transparency laws,{" "}
          <strong>
            including any decision to enable or use third-party AI tools to evaluate,
            assist, or assess candidates during a session
          </strong>
          .
        </p>
      </LegalSection>

      <LegalSection
        number="07"
        title="Intellectual Property, User License & Feedback"
      >
        <p>
          <strong>Limited License to Use the Service:</strong> Subject to your
          compliance with these Terms, we grant you a limited, revocable,
          non-exclusive, non-transferable, non-sublicensable license to access and
          use the Service for evaluation, testing, and collaborative coding
          sessions.
        </p>
        <p>
          <strong>Your Content:</strong> We claim zero ownership over source code,
          SQL schemas, execution outputs, prompts, AI replies, or exports you create
          in a room. You grant us a transient, worldwide, royalty-free technical
          license—including through our hosting and edge infrastructure providers
          (such as Cloudflare, Inc.)—to transmit, merge, and temporarily store CRDT
          updates for active room participants until scheduled deletion. We never
          use room content to train AI models. Any IP ownership dispute between an
          interviewer and a candidate is governed solely by their separate
          agreements.
        </p>
        <p>
          <strong>Feedback:</strong> If you submit bug reports, ideas, or
          suggestions regarding {LEGAL_CONFIG.productName}, we may use and
          incorporate them freely without restriction, attribution, or compensation.
        </p>
        <p>
          <strong>Our Service &amp; Open-Source Notices:</strong> The{" "}
          {LEGAL_CONFIG.productName} application, branding, and sync software are
          proprietary (&ldquo;All Rights Reserved&rdquo;), excluding third-party
          open-source components (including Pyodide under MPL-2.0, PGlite under
          Apache-2.0, Monaco Editor, Ruff, esbuild, and Yjs), whose licenses and
          source-availability notices appear at{" "}
          <a
            href="/THIRD-PARTY-NOTICES.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#00CDBE] hover:underline"
          >
            /THIRD-PARTY-NOTICES.txt
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection
        number="08"
        title="Acceptable Use Policy & Abuse Reporting"
      >
        <p>
          You agree not to misuse the Service or its browser sandboxes, including
          by:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
          <li>
            Running cryptomining scripts, malware, denial-of-service loops, or
            automated WebSocket room-creation floods against our infrastructure;
          </li>
          <li>
            Using browser sandboxes or Tab Relay to probe private/internal networks,
            attack third-party services, or attempt sandbox or CSP bypasses;
          </li>
          <li>
            Uploading or distributing unlawful, defamatory, harassing, or infringing
            material, or violating your AI provider&apos;s acceptable use policies.
          </li>
        </ul>
        <p>
          <strong>Abuse &amp; Takedown Reports:</strong> To report an active room
          hosting abusive, illegal, or infringing material, contact{" "}
          <ContactLink /> with the room ID or URL and details so we can investigate
          and terminate or purge the session.
        </p>
      </LegalSection>

      <LegalSection
        number="09"
        title="Disclaimer of Warranties & Limitation of Liability"
      >
        <p>
          The disclaimers and limitations in this Section protect{" "}
          <strong>
            {LEGAL_CONFIG.operatorName}, any successor corporate entity, and our
            affiliates, licensors, and infrastructure or service providers
          </strong>{" "}
          (collectively, the &ldquo;Protected Parties&rdquo;).
        </p>
        <p className="uppercase text-xs tracking-wide text-slate-400 font-mono">
          TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, THE SERVICE IS PROVIDED
          &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE,&rdquo; WITHOUT WARRANTIES OF
          ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A
          PARTICULAR PURPOSE, NON-INFRINGEMENT, OR DATA RETENTION.
        </p>
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL ANY
          PROTECTED PARTY BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL,
          CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF DATA, LOST INTERVIEW
          RECORDS, LOST PROFITS, THIRD-PARTY AI API CHARGES, OR PROVIDER ACCOUNT
          SUSPENSION ARISING FROM YOUR USE OF THE SERVICE. THE PROTECTED
          PARTIES&apos; TOTAL AGGREGATE LIABILITY FOR ANY CLAIM RELATING TO THE FREE
          SERVICE SHALL NOT EXCEED{" "}
          <strong>${LEGAL_CONFIG.freeTierLiabilityCapUsd}.00 USD</strong>.
        </p>
        <p>
          Some jurisdictions do not allow the exclusion of certain implied
          warranties or the limitation of certain liabilities (such as for gross
          negligence, willful misconduct, or non-waivable statutory consumer rights);
          in such jurisdictions, the exclusions and limitations above apply to the
          fullest extent permitted by applicable law.
        </p>
      </LegalSection>

      <LegalSection
        number="10"
        title="Indemnification, Governing Law & Venue, and Assignment"
      >
        <p>
          To the maximum extent permitted by applicable law, you agree to
          indemnify, defend, and hold harmless the Protected Parties from and against
          any third-party claims, demands, liabilities, damages, losses, and
          expenses (including reasonable attorneys&apos; fees) arising out of your
          room content, sharing or leakage of room links, hiring or candidate
          assessment practices, violation of these Terms, or third-party AI API /
          Tab Relay usage.
        </p>
        <p>
          <strong>Governing Law &amp; Exclusive Venue:</strong> These Terms and any
          dispute arising out of or relating to the Service are governed by the laws
          of the <strong>{LEGAL_CONFIG.governingLawState}</strong>, without regard
          to conflict-of-law principles. To the extent permitted by applicable law,
          you and we agree to submit to the exclusive jurisdiction and venue of{" "}
          <strong>{LEGAL_CONFIG.exclusiveVenueCourts}</strong>.
        </p>
        <p>
          <strong>Assignment:</strong> We may assign or transfer these Terms and the
          operation of {LEGAL_CONFIG.productName} to a successor corporate entity
          (such as a limited liability company or corporation formed to operate the
          Service) without prior consent.
        </p>
      </LegalSection>

      <LegalSection number="11" title="General Provisions & Contact">
        <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
          <li>
            <strong>Severability:</strong> If any provision of these Terms is held
            invalid or unenforceable, that provision will be enforced to the maximum
            extent permissible and the remaining provisions will remain in full
            force and effect.
          </li>
          <li>
            <strong>No Waiver:</strong> Failure or delay in enforcing any right or
            provision under these Terms does not constitute a waiver of that right.
          </li>
          <li>
            <strong>Entire Agreement:</strong> These Terms together with our Privacy
            Policy constitute the entire agreement between you and us regarding the
            Service.
          </li>
          <li>
            <strong>Survival:</strong> Sections 03, 04, 05, 06, 07, 09, 10, and 11
            survive the end of any room session or termination of your access.
          </li>
        </ul>
        <p>
          Questions, legal notices, or abuse reports: <ContactLink />.
        </p>
      </LegalSection>
    </div>
  );
}

function PrivacyContent() {
  return (
    <div className="space-y-6">
      <LegalSection number="01" title="Privacy-by-Architecture & Data Roles">
        <p>
          {LEGAL_CONFIG.productName} is engineered to minimize server-side data
          exposure. Code execution (Python via Pyodide, TypeScript/React via esbuild
          in opaque-origin sandboxes, and PostgreSQL via PGlite) runs inside your
          browser, and raw BYOK API keys stay inside tab memory in our client code
          while shared AI chat and relayed prompts sync across the room like
          workspace edits.
        </p>
        <p>
          <strong>Controller vs. Service Provider Roles:</strong> For minimal edge
          routing and security telemetry, {LEGAL_CONFIG.operatorName} acts as data
          controller. When an employer or hiring team uses a room to interview a
          candidate, the <strong>interviewing organization</strong> acts as the data
          controller (&ldquo;Business&rdquo;) deciding what personal data is
          discussed or exported, while {LEGAL_CONFIG.productName} acts solely as a
          transient technical conduit and processor.
        </p>
        <p>
          <strong>No DPAs or BAAs in Free V1 Demo:</strong> Because Version 1 is a
          free, unauthenticated experimental technology demonstration,{" "}
          {LEGAL_CONFIG.productName} does not execute Data Processing Agreements
          (DPAs), customer-specific Standard Contractual Clauses, or Business
          Associate Agreements (BAAs). Organizations requiring a signed DPA or BAA
          must not enter regulated data or candidate personal data into the Service.
        </p>
      </LegalSection>

      <LegalSection number="02" title="Complete Data & Telemetry Inventory">
        <p>
          The table below reflects the behavior of the {LEGAL_CONFIG.productName}{" "}
          codebase:
        </p>
        <div className="rounded-xl border border-white/[0.08] bg-[#07090d]/70 divide-y divide-white/[0.06] overflow-hidden">
          {PRIVACY_INVENTORY.map((row) => (
            <div key={row.category} className="p-4 space-y-1.5">
              <div className="text-sm font-medium text-white">{row.category}</div>
              <p className="text-xs leading-relaxed text-slate-300">
                <span className="font-mono text-slate-400">Data: </span>
                {row.collected}
              </p>
              <p className="text-xs leading-relaxed text-slate-300">
                <span className="font-mono text-slate-400">Where it goes: </span>
                {row.storageAndRecipients}
              </p>
              <p className="text-xs leading-relaxed text-[#00CDBE]">
                <span className="font-mono text-slate-400">Retention: </span>
                {row.retention}
              </p>
            </div>
          ))}
        </div>
      </LegalSection>

      <LegalSection
        number="03"
        title="Legal Bases & International Transfers (GDPR / UK GDPR)"
      >
        <p>
          Where European or UK data protection laws apply, we process transient room
          sync data under <strong>Article 6(1)(b)</strong> (necessary to deliver the
          collaborative session you requested) and minimal Cloudflare edge security
          logs under <strong>Article 6(1)(f)</strong> (legitimate interests in DDoS
          mitigation, abuse prevention, and service reliability).
        </p>
        <p>
          {LEGAL_CONFIG.productName} runs on Cloudflare&apos;s global edge network
          and Durable Objects infrastructure, which may route or temporarily host
          active room state in data centers outside your country under
          Cloudflare&apos;s applicable Data Privacy Framework certifications and
          Standard Contractual Clauses.
        </p>
      </LegalSection>

      <LegalSection
        number="04"
        title="Your Privacy Rights (GDPR, CCPA / CPRA, GPC & Self-Service)"
      >
        <p>
          <strong>Zero Sale or Sharing &amp; DNT / GPC Signals:</strong> We do{" "}
          <strong>not</strong> sell personal information and do not share personal
          information for cross-context behavioral advertising under the California
          Consumer Privacy Act (CCPA/CPRA) or comparable state privacy laws. Because{" "}
          {LEGAL_CONFIG.productName} performs zero behavioral tracking, profiling,
          data sales, or cross-context advertising, the Service honors Do Not Track
          (DNT) and Global Privacy Control (GPC) browser signals by default.
        </p>
        <p>
          <strong>Access, Export &amp; Deletion:</strong> While a room is active,
          any participant can export all workspace files, outputs, and chat history
          in one click (Markdown or ZIP). Room state is scheduled for automatic
          deletion approximately {LEGAL_CONFIG.roomInactivityTtlMinutes} minutes
          after all active WebSocket connections close (with a{" "}
          {LEGAL_CONFIG.maxRoomDurationHours}-hour maximum active session cap),
          subject to normal infrastructure caching and garbage-collection delays.
          Because {LEGAL_CONFIG.productName} requires no accounts, emails, or
          persistent identifiers, pursuant to <strong>GDPR Article 11</strong> we
          cannot retroactively identify individuals or recover data once a room has
          been purged.
        </p>
        <p>
          <strong>Right to Object, Restrict &amp; Complain:</strong> Where GDPR or
          UK GDPR applies, you have the right to object to processing based on
          legitimate interests (Article 6(1)(f)), request restriction of
          processing, and lodge a complaint with your local data protection
          supervisory authority (such as an EU supervisory authority or the UK
          Information Commissioner&apos;s Office).
        </p>
      </LegalSection>

      <LegalSection number="05" title="Children, Policy Updates & Contact">
        <p>
          The Service is not directed to children under{" "}
          {LEGAL_CONFIG.minimumAgeYears}, and we do not knowingly collect personal
          information from them. If a parent or legal guardian believes a minor
          under {LEGAL_CONFIG.minimumAgeYears} has submitted personal information in
          an active room, please contact us via the contact link below with the
          room URL or ID so we can purge the active session (noting that idle
          rooms are already scheduled for automatic deletion approximately{" "}
          {LEGAL_CONFIG.roomInactivityTtlMinutes} minutes after disconnect).
        </p>
        <p>
          We may update this Privacy Policy by posting a revised version with a new
          Last Updated date, or assign it to a successor legal entity as the
          Service evolves.
        </p>
        <p>
          Privacy requests, parent/guardian notices, or questions: <ContactLink />.
        </p>
      </LegalSection>
    </div>
  );
}

export function LegalView({
  activeDoc,
  onSelectDoc,
  onNavigateHome,
  hostedUrls,
}: LegalViewProps) {
  const isTerms = activeDoc === "terms";
  const hostedUrl = isTerms
    ? (hostedUrls?.terms ?? LEGAL_CONFIG.termlyHostedTermsUrl)
    : (hostedUrls?.privacy ?? LEGAL_CONFIG.termlyHostedPrivacyUrl);

  return (
    <div className="min-h-[100dvh] bg-[#07090d] text-slate-100 flex flex-col">
      <a
        href="#legal-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3.5 focus:py-2 focus:rounded-lg focus:bg-[#00CDBE] focus:text-[#041214] focus:text-xs focus:font-semibold"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-20 h-16 border-b border-white/[0.06] bg-[#07090d]/85 backdrop-blur-md">
        <div className="max-w-4xl w-full mx-auto px-5 sm:px-8 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              aria-label="WispRoom"
              className="inline-flex items-center gap-2 text-slate-100 hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE] rounded-md"
            >
              <WispRoomLogo className="h-7 w-auto" />
            </button>
          </div>

          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to WispRoom</span>
          </button>
        </div>
      </header>

      <main
        id="legal-main"
        className="flex-1 max-w-4xl w-full mx-auto px-5 sm:px-8 py-10 space-y-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#00CDBE]">
              Legal &amp; Architecture Disclosures · Free V1 Tech Demo
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-white">
              {isTerms ? "Terms of Service" : "Privacy Policy"}
            </h1>
            <p className="text-xs text-slate-400">
              Effective {LEGAL_CONFIG.effectiveDate} · Last Updated{" "}
              {LEGAL_CONFIG.lastUpdatedDate} · Operator:{" "}
              {LEGAL_CONFIG.operatorName}
            </p>
          </div>

          <nav
            aria-label="Legal documents"
            className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#0c1017] border border-white/[0.08] self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => onSelectDoc("terms")}
              aria-current={isTerms ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                isTerms
                  ? "bg-[#00CDBE] text-[#041214]"
                  : "text-slate-300 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Terms</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectDoc("privacy")}
              aria-current={!isTerms ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                !isTerms
                  ? "bg-[#00CDBE] text-[#041214]"
                  : "text-slate-300 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Privacy</span>
            </button>
            <a
              href="/THIRD-PARTY-NOTICES.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>OSS Notices</span>
            </a>
          </nav>
        </div>

        {hostedUrl && (
          <div className="rounded-xl border border-[#00CDBE]/35 bg-[#0e191e] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-white">
                Auto-Updating Statutory Policy (Termly Hosted Viewer)
              </div>
              <p className="text-xs text-slate-300">
                View the full statutory{" "}
                {isTerms ? "Terms of Service" : "Privacy Policy"} maintained via
                Termly in a new tab alongside WispRoom&apos;s architecture-specific
                disclosures below.
              </p>
            </div>
            <a
              href={hostedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00CDBE] hover:bg-[#19dfd0] text-[#041214] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <span>Open Hosted Policy</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        <article className="rounded-2xl p-1.5 bg-white/[0.025] ring-1 ring-white/[0.08]">
          <div className="rounded-[12px] bg-[#0c1017] border border-white/[0.06] p-6 sm:p-8">
            {isTerms ? <TermsContent onSelectDoc={onSelectDoc} /> : <PrivacyContent />}
          </div>
        </article>
      </main>
    </div>
  );
}
