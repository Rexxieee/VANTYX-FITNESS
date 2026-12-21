"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Flame,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  ApiError,
  applyWeeklyCheckin,
  generateWeeklyCheckin,
} from "@/lib/api";
import { getTodayLocalIso } from "@/lib/reminders";
import type { WeeklyCheckin } from "@/lib/types";
import { formatShortDate } from "@/lib/workoutUtils";
import { FormattedText } from "@/components/coach/FormattedText";

interface WeeklyCheckinSectionProps {
  checkins: WeeklyCheckin[];
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
}

function formatCalorieVerdict(delta: number): string {
  if (delta > 0) return `+${delta} kcal`;
  if (delta < 0) return `${delta} kcal`;
  return "HOLD";
}

export function WeeklyCheckinSection({
  checkins,
  onRefresh,
  onToast,
}: WeeklyCheckinSectionProps) {
  const [running, setRunning] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const latest = checkins[0] ?? null;
  const pastCheckins = checkins.slice(1);

  async function handleRunCheckin() {
    setError(null);
    setRunning(true);
    try {
      await generateWeeklyCheckin(getTodayLocalIso());
      await onRefresh();
      onToast("Weekly Check-In audit completed");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to run weekly check-in. Please try again.");
      }
    } finally {
      setRunning(false);
    }
  }

  async function handleApply(checkin: WeeklyCheckin) {
    setError(null);
    setApplyingId(checkin.id);
    try {
      const res = await applyWeeklyCheckin(checkin.id);
      await onRefresh();
      onToast(
        `Targets updated to ${res.profile.target_kcal?.toLocaleString()} kcal`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to apply calorie adjustment.");
      }
    } finally {
      setApplyingId(null);
    }
  }

  const weightDelta =
    latest?.avg_weight_kg != null && latest?.prev_avg_weight_kg != null
      ? Math.round((latest.avg_weight_kg - latest.prev_avg_weight_kg) * 100) /
        100
      : null;

  const adherencePct = latest?.protein_adherence_pct ?? 0;
  const adherenceGood = adherencePct >= 80;

  return (
    <div className="space-y-4">
      {/* Run Weekly Check-In CTA Card */}
      <section className="relative overflow-hidden rounded-2xl border border-[#222228] bg-[#121215] p-5">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1 bg-[#FF2E4C]"
        />
        <div className="pl-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
            <ClipboardCheck className="h-3 w-3" />
            <span>Deterministic Weekly Audit</span>
          </div>
          <h2 className="mt-2 text-base font-bold text-[#FAFAFA]">
            Weekly Check-In Engine
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
            Audits your 7-day rolling bodyweight delta, completed workouts, and
            protein adherence to determine whether calories should hold, bump,
            or trim.
          </p>

          <button
            type="button"
            disabled={running}
            onClick={handleRunCheckin}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3.5 text-xs font-bold uppercase tracking-[0.16em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>AUDITING 7-DAY DATA...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>RUN WEEKLY CHECK-IN</span>
              </>
            )}
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3.5 py-2.5 text-xs text-[#FAFAFA]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
          <span>{error}</span>
        </div>
      )}

      {/* Latest Check-In Scorecard */}
      {latest ? (
        <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#A1A1AA]">
                Week of {formatShortDate(latest.week_start_date)}
              </p>
              <h3 className="mt-0.5 text-sm font-bold text-[#FAFAFA]">
                Latest Scorecard
              </h3>
            </div>

            {latest.applied && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#22C55E]">
                <CheckCircle2 className="h-3 w-3" />
                APPLIED TO PROFILE
              </span>
            )}
          </div>

          {/* 4-Metric Grid */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                7D Avg Weight
              </p>
              <p className="font-metric mt-1 text-base font-bold text-[#FAFAFA]">
                {latest.avg_weight_kg != null
                  ? `${latest.avg_weight_kg} kg`
                  : "—"}
              </p>
              <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                {weightDelta != null
                  ? `${weightDelta > 0 ? "+" : ""}${weightDelta.toFixed(2)} kg vs prev`
                  : "Need 2 wks data"}
              </p>
            </div>

            <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Workouts Hit
              </p>
              <p className="font-metric mt-1 text-base font-bold text-[#FAFAFA]">
                {latest.workouts_completed} / {latest.workouts_planned}
              </p>
              <p className="mt-0.5 text-[10px] text-[#A1A1AA]">
                completed sessions
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                adherenceGood
                  ? "border-[#22C55E]/35 bg-[#22C55E]/10"
                  : "border-[#F59E0B]/35 bg-[#F59E0B]/10"
              }`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Protein Adherence
              </p>
              <p
                className={`font-metric mt-1 text-base font-bold ${
                  adherenceGood ? "text-[#22C55E]" : "text-[#F59E0B]"
                }`}
              >
                {adherencePct}%
              </p>
              <p className="mt-0.5 text-[10px] text-[#A1A1AA]">
                {adherenceGood ? "Above 80% gate" : "Below 80% gate"}
              </p>
            </div>

            <div className="rounded-xl border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.10] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
                Calorie Verdict
              </p>
              <p className="font-metric mt-1 inline-flex items-center gap-1 text-base font-bold text-[#FAFAFA]">
                {latest.recommended_kcal_delta !== 0 && (
                  <Flame className="h-3.5 w-3.5 text-[#FF2E4C]" />
                )}
                {formatCalorieVerdict(latest.recommended_kcal_delta)}
              </p>
              <p className="mt-0.5 text-[10px] text-[#A1A1AA]">
                deterministic rule
              </p>
            </div>
          </div>

          {/* 1-Tap Apply Button */}
          {latest.recommended_kcal_delta !== 0 && !latest.applied && (
            <button
              type="button"
              disabled={applyingId === latest.id}
              onClick={() => handleApply(latest)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] disabled:opacity-60"
            >
              {applyingId === latest.id ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>UPDATING TARGETS...</span>
                </>
              ) : (
                <span>
                  APPLY{" "}
                  {latest.recommended_kcal_delta > 0
                    ? `+${latest.recommended_kcal_delta}`
                    : latest.recommended_kcal_delta}{" "}
                  KCAL TO TARGETS
                </span>
              )}
            </button>
          )}

          {/* Narrative Report */}
          {latest.ai_report && (
            <div className="mt-4 rounded-xl border border-[#222228] bg-[#18181C] p-4">
              <FormattedText content={latest.ai_report} />
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5 text-center">
          <p className="text-xs text-[#A1A1AA]">
            No weekly check-ins yet. Tap{" "}
            <span className="font-semibold text-[#FAFAFA]">
              RUN WEEKLY CHECK-IN
            </span>{" "}
            above to generate your first audit scorecard.
          </p>
        </section>
      )}

      {/* Past Check-Ins History */}
      {pastCheckins.length > 0 && (
        <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            Past Check-Ins ({pastCheckins.length})
          </h3>
          <ul className="space-y-2">
            {pastCheckins.map((item) => {
              const isOpen = expandedId === item.id;
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-[#222228] bg-[#18181C]"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : item.id)}
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left"
                  >
                    <div>
                      <p className="font-metric text-xs font-bold text-[#FAFAFA]">
                        Week of {formatShortDate(item.week_start_date)}
                      </p>
                      <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                        {item.avg_weight_kg != null
                          ? `${item.avg_weight_kg}kg`
                          : "— kg"}{" "}
                        · {item.workouts_completed}/{item.workouts_planned} wkts ·{" "}
                        {item.protein_adherence_pct ?? 0}% P
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-metric rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          item.applied
                            ? "bg-[#22C55E]/15 text-[#22C55E]"
                            : item.recommended_kcal_delta !== 0
                              ? "bg-[#FF2E4C]/[0.14] text-[#FF2E4C]"
                              : "bg-[#121215] text-[#A1A1AA]"
                        }`}
                      >
                        {formatCalorieVerdict(item.recommended_kcal_delta)}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-[#A1A1AA]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#A1A1AA]" />
                      )}
                    </div>
                  </button>

                  {isOpen && item.ai_report && (
                    <div className="border-t border-[#222228] px-3.5 py-3">
                      <FormattedText content={item.ai_report} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
