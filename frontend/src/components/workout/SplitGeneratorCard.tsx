"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Sparkles, X } from "lucide-react";
import { ApiError, generateWorkoutSplit } from "@/lib/api";
import type { GenerateSplitResult, Goal, Profile } from "@/lib/types";

interface SplitGeneratorCardProps {
  profile: Profile | null;
  onGenerated: (result: GenerateSplitResult) => void;
  onCancel?: () => void;
}

const EQUIPMENT_OPTIONS = [
  "Commercial Gym",
  "Dumbbells & Bench",
  "Home / Bodyweight",
] as const;

const EXPERIENCE_OPTIONS = ["Beginner", "Intermediate", "Advanced"] as const;

const GOAL_OPTIONS: { value: Goal; label: string }[] = [
  { value: "cut", label: "Cut" },
  { value: "recomp", label: "Recomp" },
  { value: "lean_bulk", label: "Lean Bulk" },
];

const DAY_OPTIONS = [2, 3, 4, 5, 6, 7] as const;

export function SplitGeneratorCard({
  profile,
  onGenerated,
  onCancel,
}: SplitGeneratorCardProps) {
  const [gymDays, setGymDays] = useState<number>(
    profile?.gym_days_per_week && profile.gym_days_per_week >= 2
      ? profile.gym_days_per_week
      : 4
  );
  const [goal, setGoal] = useState<Goal>(profile?.goal ?? "lean_bulk");
  const [equipment, setEquipment] = useState<string>("Commercial Gym");
  const [experienceLevel, setExperienceLevel] = useState<string>("Intermediate");
  const [focusNotes, setFocusNotes] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setGenerating(true);

    try {
      const result = await generateWorkoutSplit({
        gym_days_per_week: gymDays,
        goal,
        equipment,
        experience_level: experienceLevel,
        focus_notes: focusNotes.trim() || null,
      });
      onGenerated(result);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to generate workout split. Please try again.");
      }
      setGenerating(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
            <Sparkles className="h-3 w-3" />
            <span>AI Split Architect</span>
          </div>
          <h2 className="mt-2 text-base font-bold text-[#FAFAFA]">
            Build Your Training Split
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
            Generates a structured progressive-overload split with compound lifts
            first and tuned rest intervals.
          </p>
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel split regeneration"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* Days / Week */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
              Days Per Week
            </span>
            <span className="font-metric text-xs font-semibold text-[#FF2E4C]">
              {gymDays} DAYS
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {DAY_OPTIONS.map((d) => {
              const selected = gymDays === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setGymDays(d)}
                  className={`font-metric rounded-xl border py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        {/* Goal */}
        <div>
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            Training Goal
          </span>
          <div className="grid grid-cols-3 gap-2">
            {GOAL_OPTIONS.map((opt) => {
              const selected = goal === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setGoal(opt.value)}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Equipment */}
        <div>
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            Equipment
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            {EQUIPMENT_OPTIONS.map((eq) => {
              const selected = equipment === eq;
              return (
                <button
                  key={eq}
                  type="button"
                  onClick={() => setEquipment(eq)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {eq}
                </button>
              );
            })}
          </div>
        </div>

        {/* Experience Level */}
        <div>
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            Experience Level
          </span>
          <div className="grid grid-cols-3 gap-2">
            {EXPERIENCE_OPTIONS.map((lvl) => {
              const selected = experienceLevel === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setExperienceLevel(lvl)}
                  className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Focus Notes */}
        <div>
          <label
            htmlFor="focus_notes"
            className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
          >
            Focus Notes (Optional)
          </label>
          <input
            id="focus_notes"
            type="text"
            value={focusNotes}
            onChange={(e) => setFocusNotes(e.target.value)}
            placeholder="e.g. Prioritize upper chest & arms, knee-friendly legs"
            className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/45 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2.5 text-xs text-[#FAFAFA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={generating}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3.5 text-xs font-bold uppercase tracking-[0.16em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>GENERATING SPLIT...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>GENERATE SPLIT</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
