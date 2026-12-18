import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import type { RuntimeTemplate } from "../../../shared/contracts";
import {
  DATA_MAP,
  RUNTIME_COPY,
  STEPS,
  type DataMapEntry,
  type ExplainerFocus,
} from "./explainer-data";
import { SystemDiagram } from "./SystemDiagram";
import { useInView } from "./useInView";

interface HowItWorksProps {
  selectedTemplate: RuntimeTemplate;
  onBackToTop: () => void;
}

const TONE_DOT_CLASS: Record<DataMapEntry["tone"], string> = {
  local: "bg-slate-400",
  shared: "bg-sky-400",
  ephemeral: "bg-violet-300",
  direct: "bg-[#00CDBE]",
};

const REVEAL_DELAY_CLASSES = [
  "explainer-delay-1",
  "explainer-delay-2",
  "explainer-delay-3",
  "explainer-delay-4",
  "explainer-delay-5",
] as const;

export function HowItWorks({
  selectedTemplate,
  onBackToTop,
}: HowItWorksProps) {
  const hasIO = typeof IntersectionObserver !== "undefined";
  const [activeIndex, setActiveIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const stepRefs = useRef<Array<HTMLElement | null>>([]);
  const [sectionRef, sectionInView] = useInView<HTMLElement>({
    threshold: 0.05,
    once: false,
  });
  const [introRef, introInView] = useInView<HTMLDivElement>({
    threshold: 0.15,
    once: true,
  });
  const [mapRef, mapInView] = useInView<HTMLDivElement>({
    threshold: 0.12,
    once: true,
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!hasIO) return;
    const nodes = stepRefs.current.filter(
      (node): node is HTMLElement => node !== null
    );
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute("data-step-index"));
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
            }
          }
        }
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 }
    );

    for (const node of nodes) {
      observer.observe(node);
    }

    return () => observer.disconnect();
  }, [hasIO]);

  const activeFocus: ExplainerFocus = hasIO
    ? (STEPS[activeIndex]?.id ?? "room")
    : "sync";
  const activeStep = STEPS[activeIndex] ?? STEPS[0];
  const runtimeSpec = RUNTIME_COPY[selectedTemplate] ?? RUNTIME_COPY.python;
  const shouldAnimate = sectionInView && !reducedMotion;

  return (
    <section
      ref={sectionRef}
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="relative z-20 scroll-mt-6 border-t border-white/[0.06] pt-20 sm:pt-28"
    >
      <div className="max-w-6xl w-full mx-auto px-5 sm:px-8 space-y-20 sm:space-y-28">
        {/* Intro */}
        <div
          ref={introRef}
          data-inview={introInView}
          className="explainer-reveal max-w-2xl space-y-4"
        >
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#00CDBE]">
            How it works
          </p>
          <h2
            id="how-it-works-title"
            tabIndex={-1}
            className="landing-display text-2xl sm:text-3xl lg:text-[2.15rem] font-semibold tracking-[-0.03em] leading-[1.12] text-white focus:outline-none"
          >
            Everything runs where you are.
          </h2>
          <p className="text-sm sm:text-[15px] leading-[1.65] text-slate-400 text-pretty">
            WispRoom does real work in your browser. A lightweight sync service
            in the middle only passes messages between participants. Here&apos;s
            what happens from opening a link to closing the tab.
          </p>
        </div>

        {/* Scrollytelling: Sticky Diagram + 5 Steps */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-7 sticky top-0 lg:top-[12vh] z-10 bg-[#07090d]/92 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none py-3 lg:py-0">
            <div className="rounded-2xl p-1.5 bg-white/[0.025] ring-1 ring-white/[0.08] shadow-[0_28px_70px_-24px_rgba(0,0,0,0.85)]">
              <div className="rounded-[12px] bg-[#0c1017] border border-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-3 sm:p-4 space-y-3">
                <div className="max-h-[34vh] lg:max-h-none flex items-center justify-center [&>svg]:max-h-[32vh] lg:[&>svg]:max-h-none">
                  <SystemDiagram
                    focus={activeFocus}
                    runtimeLabel={runtimeSpec.label}
                    animate={shouldAnimate}
                  />
                </div>

                {/* Legend */}
                <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono text-slate-400">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="inline-block w-4 h-0.5 bg-sky-400 rounded-full"
                      aria-hidden="true"
                    />
                    synced edits
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="inline-block w-4 border-t border-dashed border-violet-300"
                      aria-hidden="true"
                    />
                    presence
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="inline-block w-4 h-0.5 bg-[#00CDBE] rounded-full"
                      aria-hidden="true"
                    />
                    your key&apos;s path
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="inline-block w-3 h-3 rounded-[3px] border border-white/25 bg-[repeating-linear-gradient(45deg,#0c1017,#0c1017_2px,rgba(255,255,255,0.12)_2px,rgba(255,255,255,0.12)_4px)]"
                      aria-hidden="true"
                    />
                    lightweight sync service
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <span className="sr-only" aria-live="polite">
              {activeStep.kicker}: {activeStep.title}
            </span>
            <ol className="space-y-6 lg:space-y-0">
              {STEPS.map((step, index) => {
                const isActive = !hasIO || activeIndex === index;
                const bodyText =
                  step.id === "run"
                    ? `${runtimeSpec.body} ${step.body}`
                    : step.body;

                return (
                  <li
                    key={step.id}
                    ref={(el) => {
                      stepRefs.current[index] = el;
                    }}
                    data-step-index={index}
                    data-active={isActive}
                    className="explainer-step min-h-[52vh] lg:min-h-[70vh] flex items-center"
                  >
                    <article
                      className={`w-full pl-5 py-2 border-l-2 transition-colors duration-300 ${
                        isActive
                          ? "border-[#00CDBE]"
                          : "border-white/[0.08]"
                      }`}
                    >
                      <p className="text-[11px] font-mono tracking-[0.08em] text-[#00CDBE]">
                        {step.kicker}
                      </p>
                      <h3 className="mt-2 text-lg sm:text-xl font-semibold tracking-[-0.02em] text-white">
                        {step.title}
                      </h3>
                      <p className="mt-3 text-sm leading-[1.65] text-slate-300 text-pretty">
                        {bodyText}
                      </p>
                      <ul className="mt-4 space-y-1.5 text-xs text-slate-400">
                        {step.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className="flex items-start gap-2"
                          >
                            <span
                              className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#00CDBE]/80 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* What stays where */}
        <div ref={mapRef} className="space-y-6">
          <div
            data-inview={mapInView}
            className="explainer-reveal space-y-2 max-w-xl"
          >
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#00CDBE]">
              Data boundaries
            </p>
            <h3 className="landing-display text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-white">
              What stays where
            </h3>
          </div>

          <div className="rounded-2xl p-1.5 bg-white/[0.025] ring-1 ring-white/[0.08]">
            <div className="rounded-[12px] bg-[#0c1017] border border-white/[0.06] divide-y divide-white/[0.06]">
              <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3 text-[11px] font-mono uppercase tracking-[0.08em] text-slate-400">
                <div className="col-span-4">Data</div>
                <div className="col-span-4">Where it lives</div>
                <div className="col-span-4">Where it goes</div>
              </div>

              {DATA_MAP.map((row, idx) => (
                <div
                  key={row.item}
                  data-inview={mapInView}
                  className={`explainer-reveal ${
                    REVEAL_DELAY_CLASSES[idx] ?? "explainer-delay-5"
                  } grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 px-4 sm:px-5 py-4 items-center`}
                >
                  <div className="md:col-span-4 flex items-center gap-2.5 text-sm font-medium text-slate-100">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${TONE_DOT_CLASS[row.tone]}`}
                      aria-hidden="true"
                    />
                    <span>{row.item}</span>
                  </div>
                  <div className="md:col-span-4 text-xs sm:text-[13px] text-slate-300 pl-4.5 md:pl-0">
                    <span className="md:hidden text-slate-500 font-mono text-[11px] mr-1.5">
                      Lives:
                    </span>
                    {row.lives}
                  </div>
                  <div className="md:col-span-4 text-xs sm:text-[13px] text-slate-400 pl-4.5 md:pl-0">
                    <span className="md:hidden text-slate-500 font-mono text-[11px] mr-1.5">
                      Leaves:
                    </span>
                    {row.leaves}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Close */}
        <div className="pt-4 pb-6 flex flex-col items-center text-center gap-4">
          <p className="text-sm text-slate-400">
            Ready? Pick an environment and open a room.
          </p>
          <button
            type="button"
            onClick={onBackToTop}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/[0.16] text-slate-200 text-xs font-medium whitespace-nowrap transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00CDBE] cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Back to the top</span>
          </button>
        </div>
      </div>
    </section>
  );
}
