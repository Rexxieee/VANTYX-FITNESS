"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Flame,
  Footprints,
  Smartphone,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { getProfile } from "@/lib/api";
import type { Goal } from "@/lib/types";
import { AppWalkthroughVisual } from "@/components/guide/AppWalkthroughVisual";
import { ExerciseLibrarySection } from "@/components/guide/ExerciseLibrarySection";
import { StepSyncFlowchart } from "@/components/guide/StepSyncFlowchart";

interface GoalPlaybook {
  id: Goal;
  tabLabel: string;
  headline: string;
  scalePace: string;
  dailySteps: string;
  adherenceFloor: string;
  checkInTrigger: string;
  trainingRule: string;
  nutritionRule: string;
  checkInRule: string;
}

const GOAL_PLAYBOOKS: Record<Goal, GoalPlaybook> = {
  lean_bulk: {
    id: "lean_bulk",
    tabLabel: "Lean Bulk",
    headline: "Build lean muscle steadily without unnecessary fat gain.",
    scalePace: "+0.2 to +0.35 kg/wk",
    dailySteps: "7k–8k",
    adherenceFloor: ">= 80% Protein",
    checkInTrigger: "+150 kcal if stalled",
    trainingRule:
      "Use double progression: hit the top of your target rep range across all working sets cleanly (RPE <= 8.5), then add +2.5 kg (upper) or +5.0 kg (lower) next session.",
    nutritionRule:
      "Lock in your daily protein target first, then fill your slight surplus with clean carbs like white rice, yam, boiled plantain, paired with eggs, stewed beef, chicken, or Titus fish.",
    checkInRule:
      "Weekly Check-In bumps calories +150 kcal if your 7-day average weight gains less than 0.15 kg/week while protein adherence stays >= 80% (or trims -100 kcal if gaining > 0.5 kg/week).",
  },
  cut: {
    id: "cut",
    tabLabel: "Cut (Fat Loss)",
    headline: "Strip body fat predictably while protecting hard-earned strength.",
    scalePace: "-0.4 to -0.7 kg/wk",
    dailySteps: "9k–12k",
    adherenceFloor: ">= 80% Protein",
    checkInTrigger: "-150 kcal if stalled",
    trainingRule:
      "Keep lifting heavy to signal muscle retention — never drop working weights just because calories are lower. Hold load and fight to maintain every rep.",
    nutritionRule:
      "Keep protein adherence >= 80% daily. Make high-leverage Nigerian swaps: choose boiled plantain over fried dodo, skim excess palm/vegetable oil from stew, and lean into boiled eggs, lean beef, chicken breast, and grilled fish.",
    checkInRule:
      "Weekly Check-In drops -150 kcal if 7-day rolling weight loss slows under 0.25 kg/week with >= 80% protein adherence (or adds +150 kcal if losing > 0.9 kg/week to protect lean tissue).",
  },
  recomp: {
    id: "recomp",
    tabLabel: "Recomp",
    headline: "Hold bodyweight steady while trading body fat for muscle density.",
    scalePace: "~0.0 kg/wk",
    dailySteps: "8k–10k",
    adherenceFloor: ">= 80% Protein",
    checkInTrigger: "HOLD calories",
    trainingRule:
      "Intensity is your main driver: chase weekly PRs and +1 rep increases across both compound lifts and isolations so strength curves keep climbing.",
    nutritionRule:
      "Stay tight around maintenance calories while hitting your daily protein target consistently so recovery stays high without driving scale drift.",
    checkInRule:
      "Weekly Check-In holds calories steady at maintenance while your e1RM strength curves and monthly Progress Vault photos confirm visible body recomposition.",
  },
};

const GOAL_ORDER: Goal[] = ["lean_bulk", "cut", "recomp"];

const DAILY_LOOP_STEPS = [
  {
    step: "01",
    title: "Morning (30s)",
    summary:
      "Log fasted scale weight on Today right after waking — let the 7-Day Rolling Average smooth out daily water swings.",
  },
  {
    step: "02",
    title: "Train (45–60m)",
    summary:
      "Open Workout, generate or launch today's split, log every working set, obey the auto-rest timer, and chase +1 rep or +2.5 kg over last week.",
  },
  {
    step: "03",
    title: "Eat (1m/meal)",
    summary:
      "Open Diet, tap quick Nigerian staples or snap a plate photo with AI Vision, and prioritize closing your daily protein bar first.",
  },
  {
    step: "04",
    title: "Sunday Audit (2m)",
    summary:
      "Open Coach → Weekly Check-In, run your deterministic audit, and tap Apply if VANTYX recommends a calorie tweak.",
  },
] as const;

interface GuideAccordionItem {
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  href?: string;
  ctaLabel?: string;
  points: string[];
  isPwaSection?: boolean;
}

const ACCORDION_ITEMS: GuideAccordionItem[] = [
  {
    id: "workout",
    title: "Workout Mode & Progressive Overload",
    subtitle: "AI Split Generator, Double Progression & Live PRs",
    icon: Dumbbell,
    href: "/workout",
    ctaLabel: "Open Workout Mode",
    points: [
      "Generate a tailored 2–7 day progressive-overload split with compound lifts first and tuned rest intervals.",
      "Double Progression tells you exactly when to hold weight and push +1 rep versus adding +2.5 kg (upper) or +5.0 kg (lower) when all sets hit top reps at RPE <= 8.5.",
      "Every logged set starts the automatic countdown rest timer, computes Epley e1RM, and lights up a Crimson NEW PR badge when you beat your all-time record.",
      "Machine taken at the gym? Tap Swap on any exercise card to rename it for that session without breaking flow.",
    ],
  },
  {
    id: "diet",
    title: "Diet Hub & Plate Photo AI",
    subtitle: "Nigerian Staples, Gemini Vision & Custom Meals",
    icon: Utensils,
    href: "/diet",
    ctaLabel: "Open Diet Hub",
    points: [
      "Log recurring Nigerian & gym staples in one tap using 0.5×, 1×, 1.5×, or 2× portion multipliers — or save your own custom staples.",
      "Snap Plate AI (Gemini Vision): take photos in bright lighting with items separated slightly on the plate, and add a short text note (e.g. '2 spoons stew, 3 eggs') for razor-sharp accuracy.",
      "Always review and tweak the editable macro preview before tapping Confirm & Log Meal.",
    ],
  },
  {
    id: "activity",
    title: "Movement & 24/7 Pocket Step Sync",
    subtitle: "Live Motion + GPS Tracker & Health Auto-Sync",
    icon: Footprints,
    href: "/activity",
    ctaLabel: "Open Movement Tracker",
    points: [
      "Live Motion + GPS Tracker works directly in Safari/Chrome for outdoor walks and runs with Screen Wake Lock and indoor stride fallback.",
      "For hands-free 24/7 counting while your phone is locked in your pocket, set up Background Auto-Sync using Apple Shortcuts (iPhone Health) or MacroDroid / Health Connect (Android).",
      "Daily steps automatically feed into your 14-day AI Coach context so NEAT recommendations match your actual output.",
    ],
  },
  {
    id: "progress",
    title: "Progress Analytics & Photo Vault",
    subtitle: "7-Day Rolling Weight, e1RM Curves & Before/After",
    icon: TrendingUp,
    href: "/progress",
    ctaLabel: "Open Progress",
    points: [
      "Ignore single-day water spikes from carbs, sodium, or late meals — judge progress strictly by your Crimson 7-Day Rolling Average line.",
      "Inspect your lift-by-lift e1RM AreaCharts and All-Time PR Board to confirm strength is trending upward.",
      "Upload fasted morning physique check-ins (Front / Side / Back) under consistent lighting every 2–4 weeks to unlock the interactive Before/After slider.",
    ],
  },
  {
    id: "coach",
    title: "AI Gym Coach & Weekly Check-In",
    subtitle: "14-Day Live Context Chat & Deterministic Audits",
    icon: Bot,
    href: "/coach",
    ctaLabel: "Open AI Coach",
    points: [
      "Coach Chat reads your last 14 days of workouts, PRs, meal logs, steps, and rolling weight — ask for instant machine swaps, ways to close a protein gap with Nigerian foods, or recovery tweaks.",
      "Weekly Check-In runs pure Python math first to compute weight delta, workouts hit, and protein adherence before Gemini writes your 3-part report.",
      "If a calorie change is recommended, tap Apply once to update your profile calorie and carb targets automatically.",
    ],
  },
  {
    id: "pwa",
    title: "Install as Phone App (PWA)",
    subtitle: "Full-Screen Standalone Mode on iOS & Android",
    icon: Smartphone,
    points: [],
    isPwaSection: true,
  },
];

export default function PlaybookPage() {
  const [userActiveGoal, setUserActiveGoal] = useState<Goal | null>(null);
  const [selectedGoal, setSelectedGoal] = useState<Goal>("lean_bulk");
  const [openSection, setOpenSection] = useState<string>("workout");

  useEffect(() => {
    let active = true;
    getProfile()
      .then((profile) => {
        if (!active) return;
        setUserActiveGoal(profile.goal);
        setSelectedGoal(profile.goal);
      })
      .catch(() => {
        // Non-blocking fallback to lean_bulk when profile is not initialized yet
      });
    return () => {
      active = false;
    };
  }, []);

  const blueprint = GOAL_PLAYBOOKS[selectedGoal];

  return (
    <div className="pb-8">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#222228] bg-[#09090B]/95 px-4 py-3.5 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="Back to Today Dashboard"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FF2E4C]">
                HOW TO GET RESULTS
              </p>
              <h1 className="text-base font-bold tracking-tight text-[#FAFAFA]">
                VANTYX Playbook
              </h1>
            </div>
          </div>

          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
            <BookOpen className="h-4 w-4 text-[#FF2E4C]" />
          </div>
        </div>
      </header>

      <div className="space-y-5 px-4 pt-5">
        {/* Section 1 — Goal-Specific Blueprint Switcher */}
        <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#FF2E4C]">
                Goal Blueprint
              </p>
              <h2 className="mt-0.5 text-sm font-bold text-[#FAFAFA]">
                Your Operating Rules
              </h2>
            </div>
            {userActiveGoal === selectedGoal && (
              <span className="rounded-md border border-[#22C55E]/40 bg-[#22C55E]/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#22C55E]">
                YOUR ACTIVE GOAL
              </span>
            )}
          </div>

          {/* 3-Tab Goal Switcher */}
          <div
            role="tablist"
            aria-label="Goal blueprint selector"
            className="mt-3.5 grid grid-cols-3 gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] p-1"
          >
            {GOAL_ORDER.map((goalId) => {
              const item = GOAL_PLAYBOOKS[goalId];
              const isSelected = selectedGoal === goalId;
              const isUserGoal = userActiveGoal === goalId;
              return (
                <button
                  key={goalId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedGoal(goalId)}
                  className={`relative rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                    isSelected
                      ? "bg-[#FF2E4C] text-[#FAFAFA]"
                      : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  <span>{item.tabLabel}</span>
                  {isUserGoal && !isSelected && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-[#22C55E] align-middle"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-3.5 text-xs leading-relaxed text-[#A1A1AA]">
            {blueprint.headline}
          </p>

          {/* 4-Stat KPI Strip */}
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Scale Pace
              </p>
              <p className="font-metric mt-1 text-sm font-bold text-[#FAFAFA]">
                {blueprint.scalePace}
              </p>
            </div>
            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Daily Steps
              </p>
              <p className="font-metric mt-1 text-sm font-bold text-[#FAFAFA]">
                {blueprint.dailySteps}
              </p>
            </div>
            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#22C55E]">
                Adherence Gate
              </p>
              <p className="font-metric mt-1 text-sm font-bold text-[#22C55E]">
                {blueprint.adherenceFloor}
              </p>
            </div>
            <div className="rounded-xl border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.10] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
                Check-In Rule
              </p>
              <p className="font-metric mt-1 text-sm font-bold text-[#FAFAFA]">
                {blueprint.checkInTrigger}
              </p>
            </div>
          </div>

          {/* Practical Playbook Rules */}
          <div className="mt-3.5 space-y-2.5">
            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]">
                Training Rule
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#FAFAFA]/90">
                {blueprint.trainingRule}
              </p>
            </div>

            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#22C55E]">
                Nutrition Rule
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#FAFAFA]/90">
                {blueprint.nutritionRule}
              </p>
            </div>

            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#F59E0B]">
                Weekly Check-In Trigger
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#FAFAFA]/90">
                {blueprint.checkInRule}
              </p>
            </div>
          </div>
        </section>

        {/* Section 2 — The Daily 4-Step Loop */}
        <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-4 w-4 text-[#FF2E4C]" />
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
              The Daily 4-Step Loop
            </h2>
          </div>

          <div className="space-y-2.5">
            {DAILY_LOOP_STEPS.map((item) => (
              <div
                key={item.step}
                className="flex items-start gap-3 rounded-xl border border-[#222228] bg-[#18181C] p-3.5"
              >
                <span className="font-metric flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.14] text-xs font-bold text-[#FF2E4C]">
                  {item.step}
                </span>
                <div>
                  <h3 className="text-xs font-bold text-[#FAFAFA]">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#A1A1AA]">
                    {item.summary}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Visual App Walkthrough */}
        <AppWalkthroughVisual />

        {/* Section 3 — Feature-by-Feature Expandable Accordions */}
        <section className="space-y-2.5">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            Module Playbooks
          </h2>

          {ACCORDION_ITEMS.map((item) => {
            const Icon = item.icon;
            const isOpen = openSection === item.id;
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-[#222228] bg-[#121215]"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenSection((prev) => (prev === item.id ? "" : item.id))
                  }
                  className="flex w-full items-center justify-between gap-3 p-4 text-left"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#222228] bg-[#18181C]">
                      <Icon className="h-4 w-4 text-[#FF2E4C]" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-bold text-[#FAFAFA]">
                        {item.title}
                      </h3>
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[#FF2E4C]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-[#222228] px-4 pb-4 pt-3">
                    {item.isPwaSection ? (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]">
                            iPhone (Safari)
                          </p>
                          <ol className="mt-2 space-y-1.5 text-xs text-[#A1A1AA]">
                            <li>1. Open VANTYX in Safari (not an in-app browser).</li>
                            <li>2. Tap the <strong className="text-[#FAFAFA]">Share</strong> icon at the bottom bar.</li>
                            <li>3. Tap <strong className="text-[#FAFAFA]">Add to Home Screen → Add</strong>.</li>
                          </ol>
                        </div>

                        <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#22C55E]">
                            Android (Chrome)
                          </p>
                          <ol className="mt-2 space-y-1.5 text-xs text-[#A1A1AA]">
                            <li>1. Open VANTYX in Google Chrome.</li>
                            <li>2. Tap the <strong className="text-[#FAFAFA]">⋮</strong> menu at the top right.</li>
                            <li>3. Tap <strong className="text-[#FAFAFA]">Install App / Add to Home screen</strong>.</li>
                          </ol>
                        </div>
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {item.points.map((pt) => (
                          <li
                            key={pt}
                            className="flex items-start gap-2.5 text-xs leading-relaxed text-[#A1A1AA]"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF2E4C]" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {item.href && item.ctaLabel && (
                      <Link
                        href={item.href}
                        className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-[#FF2E4C] px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48]"
                      >
                        <span>{item.ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* 24/7 Step Auto-Sync Diagram */}
        <section className="space-y-2.5">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            24/7 Step Auto-Sync Diagram
          </h2>
          <StepSyncFlowchart />
        </section>

        {/* Visual Exercise Library */}
        <ExerciseLibrarySection />
      </div>
    </div>
  );
}
