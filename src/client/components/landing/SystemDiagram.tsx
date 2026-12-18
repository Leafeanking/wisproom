import type { ExplainerFocus } from "./explainer-data";

interface SystemDiagramProps {
  focus: ExplainerFocus;
  runtimeLabel: string;
  animate: boolean;
}

export function SystemDiagram({
  focus,
  runtimeLabel,
  animate,
}: SystemDiagramProps) {
  const isCleanup = focus === "cleanup";

  return (
    <svg
      viewBox="0 0 720 440"
      role="img"
      aria-labelledby="system-diagram-title system-diagram-desc"
      className="w-full h-auto explainer-diagram select-none"
      data-focus={focus}
    >
      <title id="system-diagram-title">
        WispRoom browser-first architecture diagram
      </title>
      <desc id="system-diagram-desc">
        Your browser and your peer&apos;s browser each run an editor, local
        runtime sandbox, and optional memory-only key vault. A lightweight sync
        service forwards synced edits and ephemeral presence, while AI requests
        go directly from your tab memory to your AI provider without passing
        through the sync service.
      </desc>

      <defs>
        <pattern
          id="sync-hatch"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="8" height="8" fill="#0c1017" />
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="8"
            stroke="rgba(255,255,255,0.065)"
            strokeWidth="2"
          />
        </pattern>

        <marker
          id="arrow-teal"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#00CDBE" />
        </marker>

        <marker
          id="arrow-muted"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#64748b" />
        </marker>

        {/* Motion paths */}
        <path
          id="path-sync-left"
          d="M 236 102 C 268 102, 268 164, 300 164"
          fill="none"
        />
        <path
          id="path-sync-right"
          d="M 420 164 C 452 164, 452 102, 484 102"
          fill="none"
        />
        <path
          id="path-presence-left"
          d="M 236 122 C 264 122, 264 198, 300 198"
          fill="none"
        />
        <path
          id="path-presence-right"
          d="M 420 198 C 456 198, 456 122, 484 122"
          fill="none"
        />
        <path
          id="path-ai-direct"
          d="M 236 286 C 266 286, 254 376, 286 376"
          fill="none"
        />
      </defs>

      {/* Subtle backdrop grid lines */}
      <g opacity="0.28" aria-hidden="true">
        <line
          x1="20"
          y1="24"
          x2="700"
          y2="24"
          stroke="rgba(255,255,255,0.04)"
          strokeWidth="1"
        />
        <line
          x1="20"
          y1="424"
          x2="700"
          y2="424"
          stroke="rgba(255,255,255,0.04)"
          strokeWidth="1"
        />
      </g>

      {/* Room link chip above sync service */}
      <g data-part="room">
        <rect
          x="266"
          y="46"
          width="188"
          height="32"
          rx="16"
          fill="#0c1017"
          stroke={focus === "room" ? "#00CDBE" : "rgba(255,255,255,0.12)"}
          strokeWidth="1.2"
        />
        <circle cx="283" cy="62" r="3.5" fill="#00CDBE" />
        <text
          x="294"
          y="66"
          fill="#e2e8f0"
          fontSize="10.5"
          className="font-mono"
        >
          /r/V1StGXR8_Z5jdHi6B-myT
        </text>
        <line
          x1="360"
          y1="78"
          x2="360"
          y2="132"
          stroke={focus === "room" ? "#00CDBE" : "rgba(255,255,255,0.16)"}
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
      </g>

      {/* Left Browser Container: Your browser */}
      <g data-part="room">
        <rect
          x="20"
          y="34"
          width="232"
          height="344"
          rx="14"
          fill="#0a0e15"
          stroke={focus === "room" ? "#00CDBE" : "rgba(255,255,255,0.12)"}
          strokeWidth="1.25"
        />
        <text
          x="36"
          y="58"
          fill="#f1f5f9"
          fontSize="12"
          fontWeight="600"
        >
          Your browser
        </text>
        <text
          x="236"
          y="58"
          textAnchor="end"
          fill="#64748b"
          fontSize="10"
          className="font-mono"
        >
          tab #1
        </text>
      </g>

      {/* Right Browser Container: Their browser */}
      <g data-part="room">
        <rect
          x="468"
          y="34"
          width="232"
          height="344"
          rx="14"
          fill="#0a0e15"
          stroke={focus === "room" ? "#00CDBE" : "rgba(255,255,255,0.12)"}
          strokeWidth="1.25"
        />
        <text
          x="484"
          y="58"
          fill="#f1f5f9"
          fontSize="12"
          fontWeight="600"
        >
          Their browser
        </text>
        <text
          x="684"
          y="58"
          textAnchor="end"
          fill="#64748b"
          fontSize="10"
          className="font-mono"
        >
          tab #2
        </text>
      </g>

      {/* Left Editor Node */}
      <g data-part="sync">
        <rect
          x="36"
          y="78"
          width="200"
          height="64"
          rx="10"
          fill="#0c1017"
          stroke={focus === "sync" ? "#00CDBE" : "rgba(255,255,255,0.1)"}
          strokeWidth="1.2"
        />
        <text x="50" y="103" fill="#f1f5f9" fontSize="12" fontWeight="500">
          Editor · shared doc
        </text>
        <text x="50" y="123" fill="#94a3b8" fontSize="10.5" className="font-mono">
          CRDT + live cursors
        </text>
      </g>

      {/* Right Editor Node */}
      <g data-part="sync">
        <rect
          x="484"
          y="78"
          width="200"
          height="64"
          rx="10"
          fill="#0c1017"
          stroke={focus === "sync" ? "#00CDBE" : "rgba(255,255,255,0.1)"}
          strokeWidth="1.2"
        />
        <text x="498" y="103" fill="#f1f5f9" fontSize="12" fontWeight="500">
          Editor · shared doc
        </text>
        <text x="498" y="123" fill="#94a3b8" fontSize="10.5" className="font-mono">
          CRDT + live cursors
        </text>
      </g>

      {/* Left Runtime Node + local loop */}
      <g data-part="run">
        <rect
          x="36"
          y="162"
          width="200"
          height="74"
          rx="10"
          fill="#0c1017"
          stroke={focus === "run" ? "#00CDBE" : "rgba(255,255,255,0.1)"}
          strokeWidth="1.2"
        />
        <text x="50" y="186" fill="#f1f5f9" fontSize="12" fontWeight="500">
          Runtime sandbox
        </text>
        <text x="50" y="205" fill="#00CDBE" fontSize="10.5" className="font-mono">
          {runtimeLabel}
        </text>
        {/* Local execution loop arrow */}
        <path
          d="M 192 222 C 216 222, 224 198, 206 184"
          fill="none"
          stroke={focus === "run" ? "#00CDBE" : "#64748b"}
          strokeWidth="1.3"
          markerEnd={focus === "run" ? "url(#arrow-teal)" : "url(#arrow-muted)"}
        />
        <text x="50" y="224" fill="#64748b" fontSize="9.5" className="font-mono">
          runs locally
        </text>
      </g>

      {/* Right Runtime Node + local loop */}
      <g data-part="run">
        <rect
          x="484"
          y="162"
          width="200"
          height="74"
          rx="10"
          fill="#0c1017"
          stroke={focus === "run" ? "#00CDBE" : "rgba(255,255,255,0.1)"}
          strokeWidth="1.2"
        />
        <text x="498" y="186" fill="#f1f5f9" fontSize="12" fontWeight="500">
          Runtime sandbox
        </text>
        <text x="498" y="205" fill="#00CDBE" fontSize="10.5" className="font-mono">
          {runtimeLabel}
        </text>
        <path
          d="M 640 222 C 664 222, 672 198, 654 184"
          fill="none"
          stroke={focus === "run" ? "#00CDBE" : "#64748b"}
          strokeWidth="1.3"
          markerEnd={focus === "run" ? "url(#arrow-teal)" : "url(#arrow-muted)"}
        />
        <text x="498" y="224" fill="#64748b" fontSize="9.5" className="font-mono">
          runs locally
        </text>
      </g>

      {/* Left Key Vault Node (RAM only) */}
      <g data-part="ai">
        <rect
          x="36"
          y="256"
          width="200"
          height="68"
          rx="10"
          fill="#0c1017"
          stroke={focus === "ai" ? "#00CDBE" : "rgba(255,255,255,0.1)"}
          strokeWidth="1.25"
        />
        {/* Minimal SVG key glyph */}
        <g
          transform="translate(50, 274)"
          stroke={focus === "ai" ? "#00CDBE" : "#94a3b8"}
          strokeWidth="1.4"
          fill="none"
        >
          <circle cx="5" cy="5" r="3.5" />
          <path d="M 8.5 5 L 17 5 M 14 5 L 14 8 M 17 5 L 17 8" />
        </g>
        <text x="74" y="283" fill="#f1f5f9" fontSize="12" fontWeight="500">
          Key vault · RAM only
        </text>
        <text x="50" y="305" fill="#94a3b8" fontSize="10.5" className="font-mono">
          endpoint pinned in tab
        </text>
      </g>

      {/* Right Optional Key Vault Node (faint) */}
      <g data-part="ai" opacity="0.55">
        <rect
          x="484"
          y="256"
          width="200"
          height="68"
          rx="10"
          fill="#0c1017"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
          strokeDasharray="4 3"
        />
        <text x="498" y="283" fill="#94a3b8" fontSize="12" fontWeight="500">
          Key vault · optional
        </text>
        <text x="498" y="305" fill="#64748b" fontSize="10.5" className="font-mono">
          or receives streamed replies
        </text>
      </g>

      {/* Sync & Presence Paths between Editors and Sync Service */}
      <g data-part="sync">
        {/* Solid sync paths */}
        <use
          href="#path-sync-left"
          stroke={focus === "sync" ? "#38bdf8" : "rgba(148,163,184,0.45)"}
          strokeWidth="1.75"
        />
        <use
          href="#path-sync-right"
          stroke={focus === "sync" ? "#38bdf8" : "rgba(148,163,184,0.45)"}
          strokeWidth="1.75"
        />

        {/* Dashed presence paths */}
        <use
          href="#path-presence-left"
          stroke={focus === "sync" ? "#c4b5fd" : "rgba(148,163,184,0.3)"}
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />
        <use
          href="#path-presence-right"
          stroke={focus === "sync" ? "#c4b5fd" : "rgba(148,163,184,0.3)"}
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />

        {animate && (
          <>
            <circle r="3.5" fill="#38bdf8">
              <animateMotion dur="2.1s" repeatCount="indefinite">
                <mpath href="#path-sync-left" />
              </animateMotion>
            </circle>
            <circle r="3.5" fill="#38bdf8">
              <animateMotion dur="2.1s" begin="0.8s" repeatCount="indefinite">
                <mpath href="#path-sync-right" />
              </animateMotion>
            </circle>
            <circle r="2.8" fill="#c4b5fd">
              <animateMotion dur="1.7s" begin="0.3s" repeatCount="indefinite">
                <mpath href="#path-presence-left" />
              </animateMotion>
            </circle>
            <circle r="2.8" fill="#c4b5fd">
              <animateMotion dur="1.7s" begin="1.0s" repeatCount="indefinite">
                <mpath href="#path-presence-right" />
              </animateMotion>
            </circle>
          </>
        )}
      </g>

      {/* Center Box: Sync service */}
      <g data-part="room sync cleanup">
        <rect
          x="300"
          y="132"
          width="120"
          height="104"
          rx="12"
          fill="url(#sync-hatch)"
          stroke={
            isCleanup || focus === "room" || focus === "sync"
              ? "#00CDBE"
              : "rgba(255,255,255,0.22)"
          }
          strokeWidth="1.5"
        />
        <text
          x="360"
          y="179"
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="12.5"
          fontWeight="600"
        >
          Sync service
        </text>
        <text
          x="360"
          y="198"
          textAnchor="middle"
          fill={isCleanup ? "#00CDBE" : "#94a3b8"}
          fontSize="10.5"
          className="font-mono"
        >
          {isCleanup ? "idle → wiped" : "lightweight"}
        </text>
      </g>

      {/* Direct Key Vault -> AI Provider Path & Node (visibly bypasses sync service) */}
      <g data-part="ai">
        <use
          href="#path-ai-direct"
          stroke="#00CDBE"
          strokeWidth="2"
          markerEnd="url(#arrow-teal)"
        />
        {animate && (
          <circle r="3.8" fill="#00CDBE">
            <animateMotion dur="1.8s" repeatCount="indefinite">
              <mpath href="#path-ai-direct" />
            </animateMotion>
          </circle>
        )}

        <rect
          x="286"
          y="348"
          width="148"
          height="56"
          rx="12"
          fill="#0c1017"
          stroke={focus === "ai" ? "#00CDBE" : "rgba(0,205,190,0.45)"}
          strokeWidth="1.4"
        />
        <text
          x="360"
          y="373"
          textAnchor="middle"
          fill="#f1f5f9"
          fontSize="12"
          fontWeight="600"
        >
          Your AI provider
        </text>
        <text
          x="360"
          y="391"
          textAnchor="middle"
          fill="#00CDBE"
          fontSize="10"
          className="font-mono"
        >
          direct TLS · skips sync
        </text>
      </g>

      {/* Export arrow off left browser for cleanup focus */}
      <g data-part="cleanup">
        <path
          d="M 136 378 L 136 402"
          fill="none"
          stroke={isCleanup ? "#00CDBE" : "#64748b"}
          strokeWidth="1.6"
          markerEnd={isCleanup ? "url(#arrow-teal)" : "url(#arrow-muted)"}
        />
        <rect
          x="84"
          y="406"
          width="104"
          height="22"
          rx="6"
          fill="#0c1017"
          stroke={isCleanup ? "#00CDBE" : "rgba(255,255,255,0.12)"}
          strokeWidth="1"
        />
        <text
          x="136"
          y="420"
          textAnchor="middle"
          fill={isCleanup ? "#f1f5f9" : "#94a3b8"}
          fontSize="10"
          className="font-mono"
        >
          workspace.zip
        </text>
      </g>
    </svg>
  );
}
