import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  Database,
  FileCode2,
  KeyRound,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { TEST_IDS, type RuntimeTemplate } from "../../shared/contracts";
import type { LegalDocId } from "../../shared/legal-config";
import { parseRoomInput } from "../../shared/room-id";
import { HowItWorks } from "./landing/HowItWorks";
import { WispRoomLogo } from "./WispRoomLogo";

interface StarterFileSpec {
  name: string;
  entrypoint?: boolean;
}

interface TemplateCardSpec {
  id: RuntimeTemplate;
  title: string;
  subtitle: string;
  runtimeLabel: string;
  icon: typeof Terminal;
  files: StarterFileSpec[];
}

const TEMPLATES: TemplateCardSpec[] = [
  {
    id: "python",
    title: "Python 3.12",
    subtitle: "Runs in a Web Worker with multi-file imports and Ruff linting.",
    runtimeLabel: "Pyodide WASM",
    icon: Terminal,
    files: [{ name: "main.py", entrypoint: true }, { name: "utils.py" }],
  },
  {
    id: "ts-console",
    title: "TypeScript / JS Console",
    subtitle: "Bundles in the browser with esbuild and runs in an isolated sandbox.",
    runtimeLabel: "esbuild + sandbox",
    icon: FileCode2,
    files: [{ name: "index.ts", entrypoint: true }, { name: "math.ts" }],
  },
  {
    id: "react-preview",
    title: "React + CSS Live Preview",
    subtitle:
      "Multi-file JSX and TSX with esm.sh packages in a live sandboxed preview.",
    runtimeLabel: "React 19",
    icon: Code2,
    files: [{ name: "App.tsx", entrypoint: true }, { name: "styles.css" }],
  },
  {
    id: "postgres",
    title: "PostgreSQL Sandbox",
    subtitle:
      "Runs Postgres locally with PGlite, resetting schema.sql before each query.sql run.",
    runtimeLabel: "PGlite WASM",
    icon: Database,
    files: [{ name: "schema.sql" }, { name: "query.sql", entrypoint: true }],
  },
];

interface LandingViewProps {
  selectedTemplate: RuntimeTemplate;
  onSelectTemplate: (template: RuntimeTemplate) => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onNavigateLegal?: (doc: LegalDocId) => void;
}

export function LandingView({
  selectedTemplate,
  onSelectTemplate,
  onCreateRoom,
  onJoinRoom,
  onNavigateLegal,
}: LandingViewProps) {
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const createRoomBtnRef = useRef<HTMLButtonElement | null>(null);

  const activeTemplate =
    TEMPLATES.find((tpl) => tpl.id === selectedTemplate) ?? TEMPLATES[0];
  const entrypointFile =
    activeTemplate.files.find((f) => f.entrypoint) ?? activeTemplate.files[0];

  const prefersReducedMotion = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const scrollToExplainer = () => {
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    document
      .getElementById("how-it-works")
      ?.scrollIntoView({ behavior, block: "start" });
    document
      .getElementById("how-it-works-title")
      ?.focus({ preventScroll: true });
  };

  const scrollToTop = () => {
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    window.scrollTo({ top: 0, behavior });
    createRoomBtnRef.current?.focus({ preventScroll: true });
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const roomId = parseRoomInput(joinInput);
    if (!roomId) {
      setJoinError("Enter a valid 21-character room ID or /r/<id> URL.");
      return;
    }
    setJoinError(null);
    onJoinRoom(roomId);
  };

  const handleLegalLinkClick = (
    e: MouseEvent<HTMLAnchorElement>,
    doc: LegalDocId
  ) => {
    if (
      onNavigateLegal &&
      e.button === 0 &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey
    ) {
      e.preventDefault();
      onNavigateLegal(doc);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col text-slate-100 overflow-x-clip bg-[#07090d]">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3.5 focus:py-2 focus:rounded-lg focus:bg-[#00CDBE] focus:text-[#041214] focus:text-xs focus:font-semibold"
      >
        Skip to content
      </a>

      <div className="landing-grain" aria-hidden="true" />

      <div className="landing-backdrop relative min-h-[100dvh] flex flex-col">
        <header className="landing-header relative z-20 h-16 border-b border-white/[0.06] bg-[#07090d]/80 backdrop-blur-md">
        <div className="max-w-6xl w-full mx-auto px-5 sm:px-8 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <WispRoomLogo
              className="h-7 w-auto text-slate-100 shrink-0"
              role="img"
              aria-label="WispRoom"
            />
            <span className="h-4 w-px bg-white/10 hidden sm:block" />
          </div>

          <div className="flex items-center gap-5 text-xs text-slate-400 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
              No server execution
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
              API keys stay in memory
            </span>
          </div>
        </div>
      </header>

        <main id="landing-main" className="relative z-20 flex-1 flex items-center">
          <div className="max-w-6xl w-full mx-auto px-5 sm:px-8 py-5 sm:py-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 xl:gap-14 items-center">
            <div className="lg:col-span-5 flex flex-col gap-6">

              <div className="landing-enter landing-delay-1 space-y-3.5">
                <h1 className="landing-display text-3xl sm:text-4xl lg:text-[2.5rem] font-semibold tracking-[-0.03em] leading-[1.08] text-white">
                  A collaborative interview IDE that runs in your browser.
                </h1>
                <p className="text-sm sm:text-[15px] leading-[1.6] text-slate-400 max-w-[46ch] text-pretty">
                  Edit code together in real time and run Python, TypeScript,
                  React, or PostgreSQL in isolated browser sandboxes. Connect
                  your own API key straight from the browser; it stays in memory
                  and never goes through our servers.
                </p>
              </div>

              <div className="landing-enter landing-delay-2 space-y-2.5">
                <div>
                  <button
                    ref={createRoomBtnRef}
                    type="button"
                    data-testid={TEST_IDS.createRoomBtn}
                    onClick={onCreateRoom}
                    className="landing-cta inline-flex items-center gap-3 pl-5 pr-2 py-2 rounded-full bg-[#00CDBE] hover:bg-[#19dfd0] text-[#041214] font-semibold text-sm whitespace-nowrap transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_10px_30px_-10px_rgba(0,205,190,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE] focus-visible:ring-offset-2 focus-visible:ring-offset-[#07090d] cursor-pointer"
                  >
                    <span>Create interview room</span>
                    <span
                      className="landing-cta-icon w-7 h-7 rounded-full bg-[#041214]/12 flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <ArrowRight className="h-4 w-4" strokeWidth={2} />
                    </span>
                  </button>
                </div>
                <p className="text-xs text-slate-400 tabular-nums">
                  Private 21-character link · No account needed
                </p>
                <p className="text-[11px] text-slate-500">
                  Experimental tech demo · Rooms auto-delete ~30m after
                  disconnect. By creating or joining a room, you agree to our{" "}
                  <a
                    href="/terms"
                    onClick={(e) => handleLegalLinkClick(e, "terms")}
                    className="text-slate-400 hover:text-[#00CDBE] underline underline-offset-2"
                  >
                    Terms of Service
                  </a>{" "}
                  and{" "}
                  <a
                    href="/privacy"
                    onClick={(e) => handleLegalLinkClick(e, "privacy")}
                    className="text-slate-400 hover:text-[#00CDBE] underline underline-offset-2"
                  >
                    Privacy Policy
                  </a>
                  .
                </p>
              </div>

              <section className="landing-enter landing-delay-3 pt-5 border-t border-white/[0.07] space-y-2">
                <label
                  htmlFor="join-room-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Join an existing room
                </label>
                <form
                  onSubmit={handleJoinSubmit}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    id="join-room-input"
                    type="text"
                    name="joinRoomIdOrUrl"
                    data-testid={TEST_IDS.joinRoomInput}
                    value={joinInput}
                    onChange={(e) => {
                      setJoinInput(e.target.value);
                      if (joinError) setJoinError(null);
                    }}
                    placeholder="Paste room ID or /r/... URL"
                    className="flex-1 bg-[#0c1017] border border-white/[0.09] rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-[#00CDBE]/60 focus:ring-2 focus:ring-[#00CDBE]/15"
                  />
                  <button
                    type="submit"
                    data-testid={TEST_IDS.joinRoomBtn}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/[0.16] text-slate-200 text-xs font-medium whitespace-nowrap transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE] cursor-pointer"
                  >
                    <span>Join room</span>
                  </button>
                </form>
                {joinError && (
                  <p
                    data-testid={TEST_IDS.joinRoomError}
                    role="alert"
                    className="text-xs text-rose-400"
                  >
                    {joinError}
                  </p>
                )}
              </section>
            </div>

            <section className="lg:col-span-7 landing-enter landing-delay-2">
              <div className="rounded-2xl p-1.5 bg-white/[0.025] ring-1 ring-white/[0.08] shadow-[0_28px_70px_-24px_rgba(0,0,0,0.85)]">
                <div className="rounded-[12px] bg-[#0c1017] border border-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-[13px] font-medium text-slate-200">
                      Pick a starter environment
                    </h2>
                    <span className="text-[11px] font-mono text-slate-400">
                      Loads on demand
                    </span>
                  </div>

                  <div
                    data-testid={TEST_IDS.templateSelect}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    {TEMPLATES.map((tpl) => {
                      const Icon = tpl.icon;
                      const isSelected = selectedTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          aria-pressed={isSelected}
                          data-testid={TEST_IDS.templateOption(tpl.id)}
                          onClick={() => onSelectTemplate(tpl.id)}
                          className={`landing-card group relative text-left rounded-xl p-4 border transition-[transform,background-color,border-color,box-shadow] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE] cursor-pointer flex flex-col justify-between gap-3 ${
                            isSelected
                              ? "bg-[#0e191e] border-[#00CDBE]/55 shadow-[inset_0_1px_0_rgba(0,205,190,0.22),0_0_0_1px_rgba(0,205,190,0.12)]"
                              : "bg-[#10151f]/75 border-white/[0.06] hover:bg-[#131a26] hover:border-white/[0.13]"
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                                  isSelected
                                    ? "bg-[#00CDBE]/12 border-[#00CDBE]/35 text-[#00CDBE]"
                                    : "bg-white/[0.03] border-white/[0.08] text-slate-300"
                                }`}
                              >
                                <Icon className="h-4 w-4" strokeWidth={1.5} />
                              </span>
                              <span
                                className={`w-4 h-4 rounded-full flex items-center justify-center transition-colors duration-150 ${
                                  isSelected
                                    ? "bg-[#00CDBE] text-[#041214]"
                                    : "border border-white/[0.15] bg-transparent"
                                }`}
                                aria-hidden="true"
                              >
                                {isSelected && (
                                  <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                                )}
                              </span>
                            </div>

                            <div>
                              <div className="text-sm font-medium text-slate-100">
                                {tpl.title}
                              </div>
                              <p className="mt-1 text-xs leading-[1.55] text-slate-400">
                                {tpl.subtitle}
                              </p>
                            </div>
                          </div>

                          <div
                            className={`text-[11px] font-mono ${
                              isSelected ? "text-[#00CDBE]" : "text-slate-400"
                            }`}
                          >
                            {tpl.runtimeLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-3.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-400">Starter workspace</span>
                      <div
                        key={activeTemplate.id}
                        className="landing-swap flex flex-wrap items-center gap-1.5"
                      >
                        {activeTemplate.files.map((file) => (
                          <span
                            key={file.name}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-mono text-[11px] border ${
                              file.entrypoint
                                ? "bg-[#00CDBE]/10 border-[#00CDBE]/30 text-slate-100"
                                : "bg-white/[0.03] border-white/[0.07] text-slate-400"
                            }`}
                          >
                            {file.entrypoint && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#00CDBE]"
                                aria-hidden="true"
                              />
                            )}
                            {file.name}
                          </span>
                        ))}
                      </div>
                    </div>

                    <span className="text-slate-400 font-mono text-[11px]">
                      Entry: {entrypointFile.name}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div className="mt-6 lg:mt-8 flex justify-center">
            <button
              type="button"
              onClick={scrollToExplainer}
              aria-controls="how-it-works"
              className="landing-enter landing-delay-4 explainer-cue inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-slate-400 hover:text-slate-200 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE] cursor-pointer"
            >
              <span>See how it works</span>
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </main>
      </div>

      <HowItWorks
        selectedTemplate={selectedTemplate}
        onBackToTop={scrollToTop}
      />

      <footer className="relative z-20 mt-16 border-t border-white/[0.06] py-8">
        <div className="max-w-6xl w-full mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <p>
            WispRoom · interview IDE
          </p>
          <nav
            aria-label="Legal and attributions"
            className="flex flex-wrap items-center gap-x-5 gap-y-2"
          >
            <a
              href="/terms"
              onClick={(e) => handleLegalLinkClick(e, "terms")}
              className="hover:text-[#00CDBE] transition-colors"
            >
              Terms of Service
            </a>
            <a
              href="/privacy"
              onClick={(e) => handleLegalLinkClick(e, "privacy")}
              className="hover:text-[#00CDBE] transition-colors"
            >
              Privacy Policy
            </a>
            <a
              href="/THIRD-PARTY-NOTICES.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#00CDBE] transition-colors"
            >
              Open-Source Notices
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
