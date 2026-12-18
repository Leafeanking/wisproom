import type { RuntimeTemplate } from "../../../shared/contracts";

export type ExplainerFocus = "room" | "sync" | "run" | "ai" | "cleanup";

export interface ExplainerStep {
  id: ExplainerFocus;
  kicker: string;
  title: string;
  body: string;
  bullets: string[];
}

export const STEPS: ExplainerStep[] = [
  {
    id: "room",
    kicker: "01 · Open a room",
    title: "A single shared link, equal permissions",
    body: "Creating a room mints a private 21-character link at /r/…. Everyone who opens it gets the same permissions. There are no accounts, no interviewer-only views, and nothing hidden.",
    bullets: [
      "No sign-up",
      "Equal participants",
      "Share the link to invite",
    ],
  },
  {
    id: "sync",
    kicker: "02 · Edit together",
    title: "Conflict-free edits, ephemeral presence",
    body: "Every keystroke becomes a small CRDT update. A lightweight sync service passes updates between browsers, and each browser merges them, so edits never clobber each other. Cursors, selections and Follow mode travel on a lighter presence channel that is never saved.",
    bullets: [
      "Conflict-free merging (Yjs)",
      "Files keyed by stable IDs, so renames are safe",
      "Follow a teammate's cursor",
    ],
  },
  {
    id: "run",
    kicker: "03 · Run it in your browser",
    title: "Code executes on your own machine",
    body: "Whoever presses Run executes the code on their own machine. The server never runs code.",
    bullets: [
      "Isolated sandbox",
      "Loads on demand",
      "No server execution",
    ],
  },
  {
    id: "ai",
    kicker: "04 · Bring your own AI key",
    title: "Direct from tab memory to your provider",
    body: "Your API key lives only in this tab's memory. It is never saved to storage, never synced to the room, and never sent through our sync service. Requests go straight from your browser to the provider you chose. Streaming replies show up for everyone live, and suggested edits arrive as a staged diff you accept or reject.",
    bullets: [
      "Memory-only key vault",
      "Endpoint pinned locally",
      "Optional: power AI for the room, with a cap and a kill switch",
    ],
  },
  {
    id: "cleanup",
    kicker: "05 · Leave nothing behind",
    title: "Export anytime, auto-wiped when idle",
    body: "Export the workspace as a zip right in the browser. When a room sits idle, the sync service deletes everything it held.",
    bullets: [
      "Client-side export",
      "Auto-deletes when idle",
      "Close the tab and your key is gone",
    ],
  },
];

export const RUNTIME_COPY: Record<
  RuntimeTemplate,
  { label: string; body: string }
> = {
  python: {
    label: "Pyodide · Web Worker",
    body: "Python 3.12 boots in a Web Worker via Pyodide, and main.py can import utils.py from the shared workspace.",
  },
  "ts-console": {
    label: "esbuild · sandboxed iframe",
    body: "esbuild-wasm bundles index.ts in the browser and runs it in a sandboxed, null-origin iframe.",
  },
  "react-preview": {
    label: "React · sandboxed preview",
    body: "App.tsx is bundled in the browser and rendered in a sandboxed preview frame, with packages from esm.sh.",
  },
  postgres: {
    label: "PGlite · Web Worker",
    body: "PGlite runs real Postgres in a Web Worker. schema.sql resets the database before each query.sql run.",
  },
};

export interface DataMapEntry {
  item: string;
  lives: string;
  leaves: string;
  tone: "local" | "shared" | "ephemeral" | "direct";
}

export const DATA_MAP: DataMapEntry[] = [
  {
    item: "Code & files",
    lives: "Shared room document",
    leaves: "Synced to peers through the sync service",
    tone: "shared",
  },
  {
    item: "Code execution",
    lives: "Your browser sandbox",
    leaves: "Runs on your device; never executes on our servers",
    tone: "local",
  },
  {
    item: "Run output & SQL tables",
    lives: "Shared room document",
    leaves: "Synced to peers, deleted with the room",
    tone: "shared",
  },
  {
    item: "API key",
    lives: "This tab's memory",
    leaves: "Only to your AI provider",
    tone: "direct",
  },
  {
    item: "Cursors, follow mode, live AI tokens",
    lives: "Presence channel",
    leaves: "Broadcast live, never stored",
    tone: "ephemeral",
  },
  {
    item: "Chat history & staged diffs",
    lives: "Shared room document",
    leaves: "Synced to peers, deleted with the room",
    tone: "shared",
  },
];
