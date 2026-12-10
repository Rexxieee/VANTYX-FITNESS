"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Dumbbell,
  Footprints,
  Maximize2,
  PlayCircle,
  Scale,
  Smartphone,
  Utensils,
  X,
} from "lucide-react";

interface WalkthroughStep {
  number: 1 | 2 | 3;
  shortLabel: string;
  screenTitle: string;
  route: string;
  ctaLabel: string;
  callout: string;
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    number: 1,
    shortLabel: "Today",
    screenTitle: "Today Dashboard",
    route: "/",
    ctaLabel: "Open Today",
    callout:
      "Log your fasted morning weigh-in, check daily steps, and open Guide anytime.",
  },
  {
    number: 2,
    shortLabel: "Workout",
    screenTitle: "Workout Logger",
    route: "/workout",
    ctaLabel: "Open Workout",
    callout:
      "Tap Form Demo to see movement visuals, log every set, and beat last week by +1 rep or +2.5 kg.",
  },
  {
    number: 3,
    shortLabel: "Diet",
    screenTitle: "Diet Hub",
    route: "/diet",
    ctaLabel: "Open Diet",
    callout:
      "Snap your plate or 1-tap Nigerian staples — hit your protein bar first.",
  },
];

function StepMockupContent({ stepNumber }: { stepNumber: 1 | 2 | 3 }) {
  if (stepNumber === 1) {
    return (
      <div className="space-y-2.5">
        {/* Top VANTYX Bar with glowing ring on Guide */}
        <div className="flex items-center justify-between rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FF2E4C]" />
            <span className="font-mono text-[11px] font-bold tracking-[0.2em] text-[#FAFAFA]">
              VANTYX
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg border border-[#FF2E4C] bg-[#FF2E4C]/[0.16] px-2 py-0.5 text-[10px] font-bold text-[#FAFAFA] ring-2 ring-[#FF2E4C]/50 shadow-[0_0_12px_rgba(255,46,76,0.45)]">
            <BookOpen className="h-3 w-3 text-[#FF2E4C]" />
            <span>Guide</span>
          </span>
        </div>

        {/* Morning Weigh-In Mini Card */}
        <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-[#FF2E4C]" />
              <span className="text-[11px] font-bold text-[#FAFAFA]">
                Morning Weigh-In
              </span>
            </div>
            <span className="font-metric rounded bg-[#121215] px-1.5 py-0.5 text-[10px] font-semibold text-[#22C55E]">
              7-Day Avg 74.6kg
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#222228] bg-[#09090B] px-2.5 py-1.5">
            <span className="font-metric text-xs font-bold text-[#FAFAFA]">
              74.8 kg
            </span>
            <span className="rounded bg-[#FF2E4C] px-2 py-0.5 text-[10px] font-bold text-[#FAFAFA]">
              Logged
            </span>
          </div>
        </div>

        {/* Daily Movement & Steps Mini Card */}
        <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Footprints className="h-3.5 w-3.5 text-[#22C55E]" />
              <span className="text-[11px] font-bold text-[#FAFAFA]">
                Daily Movement &amp; Steps
              </span>
            </div>
            <span className="rounded border border-[#22C55E]/40 bg-[#22C55E]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#22C55E]">
              Auto-Sync
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-metric text-xs font-bold text-[#FAFAFA]">
              7,420
              <span className="font-normal text-[#A1A1AA]"> / 8,000</span>
            </span>
            <span className="font-metric text-[10px] text-[#A1A1AA]">93%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#09090B]">
            <div className="h-full w-[93%] rounded-full bg-[#FF2E4C]" />
          </div>
        </div>
      </div>
    );
  }

  if (stepNumber === 2) {
    return (
      <div className="space-y-2.5">
        {/* Active Lift Card */}
        <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Dumbbell className="h-3.5 w-3.5 shrink-0 text-[#FF2E4C]" />
                <p className="truncate text-[11px] font-bold text-[#FAFAFA]">
                  Incline Dumbbell Press
                </p>
              </div>
              <p className="font-metric mt-0.5 text-[10px] text-[#22C55E]">
                TARGET: 30kg × 10 reps
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#FF2E4C] bg-[#FF2E4C]/[0.16] px-2 py-1 text-[10px] font-bold text-[#FAFAFA] ring-2 ring-[#FF2E4C]/50 shadow-[0_0_10px_rgba(255,46,76,0.4)]">
              <PlayCircle className="h-3 w-3 text-[#FF2E4C]" />
              <span>Form Demo</span>
            </span>
          </div>

          {/* Checked Working Sets */}
          <div className="mt-2.5 space-y-1.5">
            <div className="flex items-center justify-between rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/[0.08] px-2.5 py-1.5">
              <span className="font-metric text-[11px] font-semibold text-[#FAFAFA]">
                Set 1 · 30kg × 10
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#22C55E]">
                <Check className="h-3 w-3" />
                <span>Set 1 ✓</span>
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/[0.08] px-2.5 py-1.5">
              <span className="font-metric text-[11px] font-semibold text-[#FAFAFA]">
                Set 2 · 30kg × 10
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#22C55E]">
                <Check className="h-3 w-3" />
                <span>Set 2 ✓</span>
              </span>
            </div>
          </div>
        </div>

        {/* Active Crimson Rest Timer Bar */}
        <div className="rounded-xl border border-[#FF2E4C]/50 bg-[#FF2E4C]/[0.12] p-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#FF2E4C]" />
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FAFAFA]">
                Rest Timer
              </span>
            </div>
            <span className="font-metric text-xs font-bold text-[#FF2E4C]">
              01:24
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#09090B]">
            <div className="h-full w-2/3 rounded-full bg-[#FF2E4C]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Protein Progress Bar */}
      <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Utensils className="h-3.5 w-3.5 text-[#22C55E]" />
            <span className="text-[11px] font-bold text-[#FAFAFA]">
              Protein Progress Bar
            </span>
          </div>
          <span className="font-metric text-[11px] font-bold text-[#22C55E]">
            132g / 155g
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#09090B]">
          <div className="h-full w-[85%] rounded-full bg-[#22C55E]" />
        </div>
      </div>

      {/* Highlighted Scan Meal Photo CTA */}
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[#FF2E4C] bg-[#FF2E4C] px-3 py-2 text-[11px] font-bold text-[#FAFAFA] shadow-[0_0_14px_rgba(255,46,76,0.35)]">
        <Camera className="h-3.5 w-3.5" />
        <span>+ Scan Meal Photo</span>
      </div>

      {/* Quick-Log Nigerian Staples Grid */}
      <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
        <p className="mb-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#A1A1AA]">
          Quick-Log Staples
        </p>
        <div className="space-y-1.5">
          {[
            { name: "White Rice & Beef Stew", meta: "520 kcal · 34g P" },
            { name: "Boiled Eggs & Plantain", meta: "390 kcal · 19g P" },
            { name: "Grilled Titus Fish & Yam", meta: "485 kcal · 36g P" },
          ].map((staple) => (
            <div
              key={staple.name}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#222228] bg-[#09090B] px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-[#FAFAFA]">
                  {staple.name}
                </p>
                <p className="font-metric text-[9px] text-[#A1A1AA]">
                  {staple.meta}
                </p>
              </div>
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#FF2E4C]/[0.18] font-mono text-xs font-bold text-[#FF2E4C]">
                +
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function WalkthroughStepCard({ step }: { step: WalkthroughStep }) {
  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-[#222228] bg-[#121215] p-3.5">
      <div>
        {/* Mini-Phone Top Bezel */}
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#222228] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="font-metric inline-flex h-6 items-center justify-center rounded-md border border-[#FF2E4C]/50 bg-[#FF2E4C]/[0.16] px-2 text-[11px] font-bold text-[#FF2E4C]">
              [{step.number}]
            </span>
            <h3 className="text-xs font-bold text-[#FAFAFA]">
              {step.screenTitle}
            </h3>
          </div>
          <span className="font-metric text-[10px] text-[#A1A1AA]">
            {step.route}
          </span>
        </div>

        {/* Mini-Phone Screen Frame */}
        <div className="rounded-xl border border-[#222228] bg-[#09090B] p-2.5">
          <div className="mb-2 flex items-center justify-center">
            <span className="h-1 w-10 rounded-full bg-[#222228]" />
          </div>
          <StepMockupContent stepNumber={step.number} />
        </div>

        {/* Callout Box */}
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.08] p-2.5">
          <span className="font-metric shrink-0 text-[11px] font-bold text-[#FF2E4C]">
            [{step.number}]
          </span>
          <p className="text-xs leading-relaxed text-[#FAFAFA]/95">
            {step.callout}
          </p>
        </div>
      </div>

      <Link
        href={step.route}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF2E4C] px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48]"
      >
        <span>{step.ctaLabel}</span>
        <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

/**
 * Interactive 3-screen visual walkthrough showing core VANTYX flows.
 */
export function AppWalkthroughVisual() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);

  const activeStep = WALKTHROUGH_STEPS[activeIndex];

  return (
    <section className="@container rounded-2xl border border-[#222228] bg-[#121215] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-[#FF2E4C]" />
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
              Visual App Walkthrough
            </h2>
            <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
              See exactly what to tap across your 3 daily screens
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDesktopModalOpen(true)}
          className="hidden shrink-0 items-center gap-1 rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1.5 text-[10px] font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50 sm:inline-flex @3xl:hidden"
        >
          <Maximize2 className="h-3 w-3 text-[#FF2E4C]" />
          <span>3-Screen View</span>
        </button>
      </div>

      {/* Narrow / Mobile View: Tap-to-switch Pills + Single-Card Stepper */}
      <div className="mt-3.5 @3xl:hidden">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] p-1">
          {WALKTHROUGH_STEPS.map((step, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={step.number}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? "bg-[#FF2E4C] text-[#FAFAFA]"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                <span className="font-metric text-[10px] font-bold">
                  [{step.number}]
                </span>
                <span>{step.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3">
          <WalkthroughStepCard step={activeStep} />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50 disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Prev</span>
          </button>

          <span className="font-metric text-[11px] font-semibold text-[#A1A1AA]">
            Step {activeIndex + 1} of {WALKTHROUGH_STEPS.length}
          </span>

          <button
            type="button"
            disabled={activeIndex === WALKTHROUGH_STEPS.length - 1}
            onClick={() =>
              setActiveIndex((i) =>
                Math.min(WALKTHROUGH_STEPS.length - 1, i + 1)
              )
            }
            className="inline-flex items-center gap-1 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50 disabled:opacity-40"
          >
            <span>Next</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Wide Desktop Container View: 3-Column Grid */}
      <div className="mt-4 hidden gap-3 @3xl:grid @3xl:grid-cols-3">
        {WALKTHROUGH_STEPS.map((step) => (
          <WalkthroughStepCard key={step.number} step={step} />
        ))}
      </div>

      {/* Desktop Full 3-Screen Modal (breaks out of max-w-md shell cleanly) */}
      {desktopModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="VANTYX 3-Screen Visual Walkthrough"
          onClick={() => setDesktopModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[#222228] bg-[#09090B] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#FF2E4C]">
                  VANTYX 3-Screen Flow
                </p>
                <h3 className="text-base font-bold text-[#FAFAFA]">
                  Visual App Walkthrough
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDesktopModalOpen(false)}
                aria-label="Close 3-screen view"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {WALKTHROUGH_STEPS.map((step) => (
                <WalkthroughStepCard key={`modal-${step.number}`} step={step} />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
