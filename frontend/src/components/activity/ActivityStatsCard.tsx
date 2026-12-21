"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Flame, Footprints, Loader2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, logActivity, updateStepGoal } from "@/lib/api";
import { getTodayLocalIso } from "@/lib/reminders";
import type { ActivitySummary, DailyActivityDay } from "@/lib/types";
import { formatShortDate } from "@/lib/workoutUtils";

interface ActivityStatsCardProps {
  summary: ActivitySummary;
  onUpdated: () => Promise<void>;
  onToast: (message: string) => void;
}

const QUICK_GOALS = [6000, 8000, 10000, 12000] as const;

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: DailyActivityDay }>;
}

function StepBarTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border border-[#222228] bg-[#121215] px-3 py-2 shadow-xl">
      <p className="font-metric text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
        {formatShortDate(row.activity_date)}
      </p>
      <p className="font-metric mt-1 text-xs font-bold text-[#FAFAFA]">
        {row.steps.toLocaleString()} steps
      </p>
      <p className="font-metric text-[10px] text-[#A1A1AA]">
        {row.distance_km} km · {row.active_kcal} kcal
      </p>
    </div>
  );
}

export function ActivityStatsCard({
  summary,
  onUpdated,
  onToast,
}: ActivityStatsCardProps) {
  const [manualMode, setManualMode] = useState<"set" | "add">("set");
  const [manualSteps, setManualSteps] = useState("");
  const [savingManual, setSavingManual] = useState(false);
  const [savingGoal, setSavingGoal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const todaySteps = summary.today.steps;
  const goal = summary.daily_step_goal;
  const pct = Math.min(100, Math.round((todaySteps / Math.max(goal, 1)) * 100));
  const goalHit = todaySteps >= goal;

  const chartData = summary.history.slice(-7);

  async function handleManualSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const parsed = Math.round(Number(manualSteps));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 200000) {
      setError("Enter a valid step count (0–200,000).");
      return;
    }

    setSavingManual(true);
    try {
      await logActivity({
        steps: parsed,
        mode: manualMode,
        source: "manual",
        activity_date: getTodayLocalIso(),
      });
      setManualSteps("");
      await onUpdated();
      onToast(
        manualMode === "set"
          ? `Today's total set to ${parsed.toLocaleString()} steps`
          : `Added +${parsed.toLocaleString()} steps`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update steps.");
    } finally {
      setSavingManual(false);
    }
  }

  async function handleGoalClick(nextGoal: number) {
    if (nextGoal === goal) return;
    setError(null);
    setSavingGoal(nextGoal);
    try {
      await updateStepGoal(nextGoal);
      await onUpdated();
      onToast(`Daily step goal set to ${nextGoal.toLocaleString()}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.detail : "Failed to update step goal."
      );
    } finally {
      setSavingGoal(null);
    }
  }

  return (
    <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#A1A1AA]">
            Today&apos;s Movement
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`font-metric text-3xl font-bold ${
                goalHit ? "text-[#22C55E]" : "text-[#FAFAFA]"
              }`}
            >
              {todaySteps.toLocaleString()}
            </span>
            <span className="font-metric text-xs text-[#A1A1AA]">
              / {goal.toLocaleString()} steps
            </span>
          </div>
        </div>

        {summary.streak_days > 0 ? (
          <span className="font-metric inline-flex items-center gap-1 rounded-lg border border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.14] px-2.5 py-1 text-[11px] font-bold text-[#FF2E4C]">
            <Flame className="h-3.5 w-3.5" />
            {summary.streak_days}d streak
          </span>
        ) : (
          <span className="font-metric inline-flex items-center gap-1 rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1 text-[11px] text-[#A1A1AA]">
            <Footprints className="h-3.5 w-3.5" />
            7d avg {summary.avg_7d_steps.toLocaleString()}
          </span>
        )}
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#18181C]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            goalHit ? "bg-[#22C55E]" : "bg-[#FF2E4C]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-2.5 flex items-center justify-between font-metric text-[11px] text-[#A1A1AA]">
        <span>{summary.today.distance_km} km</span>
        <span>{summary.today.active_kcal} kcal active burn</span>
        <span>7d avg: {summary.avg_7d_steps.toLocaleString()}</span>
      </div>

      {/* Quick Step Goal Pills */}
      <div className="mt-4">
        <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
          Daily Step Goal
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {QUICK_GOALS.map((g) => {
            const active = goal === g;
            const busy = savingGoal === g;
            return (
              <button
                key={g}
                type="button"
                disabled={savingGoal !== null}
                onClick={() => handleGoalClick(g)}
                className={`font-metric rounded-xl border py-2 text-xs font-bold transition-colors ${
                  active
                    ? "border-[#FF2E4C] bg-[#FF2E4C] text-[#FAFAFA]"
                    : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                {busy ? "..." : `${g / 1000}k`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual Step Update */}
      <div className="mt-4 rounded-xl border border-[#222228] bg-[#18181C] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Manual Step Update
          </span>
          <div className="flex gap-1 rounded-lg border border-[#222228] bg-[#121215] p-0.5">
            <button
              type="button"
              onClick={() => setManualMode("set")}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                manualMode === "set"
                  ? "bg-[#FF2E4C] text-[#FAFAFA]"
                  : "text-[#A1A1AA]"
              }`}
            >
              Set Total
            </button>
            <button
              type="button"
              onClick={() => setManualMode("add")}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                manualMode === "add"
                  ? "bg-[#FF2E4C] text-[#FAFAFA]"
                  : "text-[#A1A1AA]"
              }`}
            >
              + Add
            </button>
          </div>
        </div>

        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max="200000"
            required
            value={manualSteps}
            onChange={(e) => setManualSteps(e.target.value)}
            placeholder={
              manualMode === "set"
                ? "Set today's total (e.g. 8500)"
                : "Steps to add (e.g. 1500)"
            }
            aria-label="Manual step count"
            className="font-metric min-w-0 flex-1 rounded-xl border border-[#222228] bg-[#121215] px-3 py-2 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/45 focus:border-[#FF2E4C] focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingManual}
            className="flex shrink-0 items-center justify-center rounded-xl bg-[#FF2E4C] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#FAFAFA] hover:bg-[#E11D48] disabled:opacity-60"
          >
            {savingManual ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : manualMode === "set" ? (
              "Set"
            ) : (
              "Add"
            )}
          </button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs text-[#FAFAFA]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
          <span>{error}</span>
        </div>
      )}

      {/* 7-Day Recharts Bar Chart */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            7-Day Step History
          </span>
          <span className="font-metric text-[10px] text-[#A1A1AA]">
            Crimson = goal hit
          </span>
        </div>

        {chartData.length === 0 ? (
          <div className="flex h-36 items-center justify-center rounded-xl border border-[#222228] bg-[#18181C] px-4 text-center text-xs text-[#A1A1AA]">
            Log steps via Live Tracker, Auto-Sync, or Manual Update to chart
            your 7-day movement trend.
          </div>
        ) : (
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 4, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#222228"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="activity_date"
                  tickFormatter={(v) => formatShortDate(String(v))}
                  tick={{ fill: "#A1A1AA", fontSize: 10 }}
                  axisLine={{ stroke: "#222228" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#A1A1AA", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip content={<StepBarTooltip />} cursor={{ fill: "#18181C" }} />
                <ReferenceLine
                  y={goal}
                  stroke="#22C55E"
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                />
                <Bar dataKey="steps" radius={[6, 6, 0, 0]} maxBarSize={32}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.activity_date}
                      fill={entry.steps >= goal ? "#FF2E4C" : "#52525B"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
