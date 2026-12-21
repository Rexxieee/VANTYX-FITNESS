"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Loader2,
  Scale,
  Trash2,
} from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, deleteWeighIn, logWeighIn } from "@/lib/api";
import type { WeighInPoint, WeighInSummary } from "@/lib/types";
import { formatShortDate } from "@/lib/workoutUtils";

interface WeightTrackerSectionProps {
  summary: WeighInSummary;
  timeframeDays: 14 | 30 | 90;
  onChangeTimeframe: (days: 14 | 30 | 90) => void;
  onUpdated: () => Promise<void>;
  onToast: (message: string) => void;
}

const TIMEFRAMES: (14 | 30 | 90)[] = [14, 30, 90];

function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: WeighInPoint }>;
}

function WeightTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  return (
    <div className="rounded-xl border border-[#222228] bg-[#121215] px-3 py-2 shadow-xl">
      <p className="font-metric text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
        {formatShortDate(point.weigh_date)}
      </p>
      <div className="mt-1 space-y-0.5 font-metric text-xs">
        <p className="text-[#FF2E4C]">
          7d Avg: <span className="font-bold">{point.rolling_avg_7d} kg</span>
        </p>
        <p className="text-[#FAFAFA]">
          Scale: <span className="font-semibold">{point.weight_kg} kg</span>
        </p>
      </div>
    </div>
  );
}

export function WeightTrackerSection({
  summary,
  timeframeDays,
  onChangeTimeframe,
  onUpdated,
  onToast,
}: WeightTrackerSectionProps) {
  const [weightInput, setWeightInput] = useState(
    summary.latest_weight_kg != null ? String(summary.latest_weight_kg) : ""
  );
  const [weighDate, setWeighDate] = useState<string>(getTodayLocalIso);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleLog(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsed = Number(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500) {
      setError("Enter a valid bodyweight in kg.");
      return;
    }

    setSaving(true);
    try {
      await logWeighIn({
        weight_kg: Math.round(parsed * 100) / 100,
        weigh_date: weighDate,
      });
      await onUpdated();
      onToast(`Logged ${parsed.toFixed(1)} kg`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to log weigh-in.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await deleteWeighIn(id);
      await onUpdated();
      onToast("Weigh-in deleted");
    } catch (err) {
      onToast(
        err instanceof ApiError ? err.detail : "Failed to delete weigh-in."
      );
    } finally {
      setDeletingId(null);
    }
  }

  const delta = summary.weekly_delta_kg;
  const deltaFormatted =
    delta == null
      ? "—"
      : `${delta > 0 ? "+" : ""}${delta.toFixed(2)} kg`;
  const deltaClass =
    delta == null
      ? "text-[#A1A1AA]"
      : Math.abs(delta) <= 0.15
        ? "text-[#FAFAFA]"
        : delta > 0
          ? "text-[#22C55E]"
          : "text-[#FF2E4C]";

  const reversedPoints = [...summary.points].reverse();

  return (
    <div className="space-y-4">
      {/* Compact Log Weigh-In Bar */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="mb-2.5 flex items-center gap-2">
          <Scale className="h-4 w-4 text-[#FF2E4C]" />
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            Log Morning Weigh-In
          </h2>
        </div>

        <form onSubmit={handleLog} className="flex items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="20"
            max="350"
            required
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            placeholder="80.0 kg"
            aria-label="Bodyweight in kg"
            className="font-metric w-24 shrink-0 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm font-bold text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none"
          />
          <input
            type="date"
            value={weighDate}
            max={getTodayLocalIso()}
            onChange={(e) => setWeighDate(e.target.value)}
            aria-label="Weigh-in date"
            className="font-metric min-w-0 flex-1 rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2.5 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="flex shrink-0 items-center justify-center rounded-xl bg-[#FF2E4C] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "LOG"}
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-2.5 flex items-center gap-1.5 text-xs text-[#FF2E4C]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* KPI Stat Strip */}
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Latest
          </p>
          <p className="font-metric mt-1 text-base font-bold text-[#FAFAFA]">
            {summary.latest_weight_kg != null
              ? `${summary.latest_weight_kg} kg`
              : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
            7-Day Avg
          </p>
          <p className="font-metric mt-1 text-base font-bold text-[#FAFAFA]">
            {summary.current_7d_avg_kg != null
              ? `${summary.current_7d_avg_kg} kg`
              : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Weekly Δ
          </p>
          <p className={`font-metric mt-1 text-base font-bold ${deltaClass}`}>
            {deltaFormatted}
          </p>
        </div>
      </section>

      {/* Recharts 7-Day Rolling Trend */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              7-Day Rolling Trend
            </h2>
            <p className="text-[10px] text-[#A1A1AA]">
              Dashed: daily scale · Crimson: 7d calendar average
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-[#222228] bg-[#18181C] p-0.5">
            {TIMEFRAMES.map((tf) => {
              const active = timeframeDays === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onChangeTimeframe(tf)}
                  className={`font-metric rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                    active
                      ? "bg-[#FF2E4C] text-[#FAFAFA]"
                      : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {tf}D
                </button>
              );
            })}
          </div>
        </div>

        {summary.points.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-xl border border-[#222228] bg-[#18181C] px-4 text-center text-xs text-[#A1A1AA]">
            Log your first morning weigh-in above to start tracking your 7-day
            rolling trend.
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={summary.points}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#222228"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="weigh_date"
                  tickFormatter={(v) => formatShortDate(String(v))}
                  tick={{ fill: "#A1A1AA", fontSize: 10 }}
                  axisLine={{ stroke: "#222228" }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  domain={["dataMin - 1", "dataMax + 1"]}
                  tick={{ fill: "#A1A1AA", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip content={<WeightTooltip />} />
                <Line
                  type="monotone"
                  dataKey="weight_kg"
                  stroke="#A1A1AA"
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                  dot={{ r: 3, fill: "#A1A1AA", strokeWidth: 0 }}
                  activeDot={{ r: 4, fill: "#FAFAFA" }}
                />
                <Line
                  type="monotone"
                  dataKey="rolling_avg_7d"
                  stroke="#FF2E4C"
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{ r: 5, fill: "#FF2E4C", stroke: "#FAFAFA", strokeWidth: 1.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Recent Weigh-Ins List */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            Recent Weigh-Ins
          </h3>
          <span className="font-metric text-[11px] text-[#A1A1AA]">
            {summary.points.length} entries
          </span>
        </div>

        {reversedPoints.length === 0 ? (
          <p className="rounded-xl border border-[#222228] bg-[#18181C] px-3 py-4 text-center text-xs text-[#A1A1AA]">
            No weigh-ins recorded in this timeframe.
          </p>
        ) : (
          <ul className="space-y-2">
            {reversedPoints.slice(0, 14).map((pt) => {
              const isDeleting = deletingId === pt.id;
              return (
                <li
                  key={pt.id}
                  className="flex items-center justify-between rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5"
                >
                  <div>
                    <p className="font-metric text-xs font-bold text-[#FAFAFA]">
                      {formatShortDate(pt.weigh_date)}
                    </p>
                    <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                      7d Avg:{" "}
                      <span className="text-[#FF2E4C]">
                        {pt.rolling_avg_7d} kg
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-metric text-sm font-bold text-[#FAFAFA]">
                      {pt.weight_kg} kg
                    </span>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDelete(pt.id)}
                      aria-label={`Delete weigh-in on ${pt.weigh_date}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
