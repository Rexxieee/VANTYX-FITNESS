"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Dumbbell, Flame, Trophy } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  StrengthHistoryPoint,
  StrengthProgressResponse,
} from "@/lib/types";
import { formatShortDate } from "@/lib/workoutUtils";

interface StrengthChartsSectionProps {
  strength: StrengthProgressResponse;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: StrengthHistoryPoint }>;
}

function StrengthTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;

  return (
    <div className="rounded-xl border border-[#222228] bg-[#121215] px-3 py-2 shadow-xl">
      <p className="font-metric text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
        {formatShortDate(pt.session_date)}
      </p>
      <div className="mt-1 space-y-0.5 font-metric text-xs">
        <p className="text-[#FF2E4C]">
          Peak e1RM: <span className="font-bold">{pt.peak_1rm} kg</span>
        </p>
        <p className="text-[#FAFAFA]">
          Top Weight: <span className="font-semibold">{pt.top_weight_kg} kg</span>
        </p>
        <p className="text-[#A1A1AA]">
          Volume: {pt.session_volume_kg.toLocaleString()} kg
        </p>
      </div>
    </div>
  );
}

export function StrengthChartsSection({ strength }: StrengthChartsSectionProps) {
  const [selectedName, setSelectedName] = useState<string>(
    strength.exercises[0]?.exercise_name ?? ""
  );

  if (strength.exercises.length === 0) {
    return (
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#222228] bg-[#18181C]">
          <Dumbbell className="h-5 w-5 text-[#FF2E4C]" />
        </div>
        <h2 className="mt-4 text-sm font-bold text-[#FAFAFA]">
          No Strength Data Yet
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
          Log working sets in Workout Mode to unlock deterministic Epley e1RM
          progression curves and your all-time PR board.
        </p>
        <Link
          href="/workout"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] hover:bg-[#E11D48]"
        >
          <span>Open Workout Mode</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    );
  }

  const activeExercise =
    strength.exercises.find((e) => e.exercise_name === selectedName) ??
    strength.exercises[0];

  return (
    <div className="space-y-4">
      {/* Top Summary Strip */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Tracked Lifts
          </p>
          <p className="font-metric mt-1 text-2xl font-bold text-[#FAFAFA]">
            {strength.exercises.length}
          </p>
          <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
            {strength.total_sessions_with_sets} sessions
          </p>
        </div>

        <div className="rounded-2xl border border-[#FF2E4C]/30 bg-[#121215] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
            All-Time PRs Logged
          </p>
          <p className="font-metric mt-1 inline-flex items-center gap-1.5 text-2xl font-bold text-[#FF2E4C]">
            <Flame className="h-5 w-5" />
            {strength.total_prs}
          </p>
          <p className="mt-0.5 text-[10px] text-[#A1A1AA]">
            Epley 1RM records
          </p>
        </div>
      </section>

      {/* Exercise Selector + AreaChart */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          {strength.exercises.map((ex) => {
            const active = ex.exercise_name === activeExercise.exercise_name;
            return (
              <button
                key={ex.exercise_name}
                type="button"
                onClick={() => setSelectedName(ex.exercise_name)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                    : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                {ex.exercise_name}
              </button>
            );
          })}
        </div>

        <div className="mb-3 flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              {activeExercise.exercise_name}
            </h2>
            <p className="font-metric text-[11px] text-[#A1A1AA]">
              Best set: {activeExercise.best_set_weight_kg}kg ×{" "}
              {activeExercise.best_set_reps} · {activeExercise.session_count}{" "}
              {activeExercise.session_count === 1 ? "session" : "sessions"}
            </p>
          </div>
          <span className="font-metric rounded-lg border border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.14] px-2.5 py-1 text-xs font-bold text-[#FF2E4C]">
            {activeExercise.best_1rm} kg e1RM
          </span>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={activeExercise.history}
              margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
            >
              <defs>
                <linearGradient id="vantyxCrimsonFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#FF2E4C" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#FF2E4C" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                stroke="#222228"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="session_date"
                tickFormatter={(v) => formatShortDate(String(v))}
                tick={{ fill: "#A1A1AA", fontSize: 10 }}
                axisLine={{ stroke: "#222228" }}
                tickLine={false}
                minTickGap={20}
              />
              <YAxis
                domain={["dataMin - 5", "dataMax + 5"]}
                tick={{ fill: "#A1A1AA", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <Tooltip content={<StrengthTooltip />} />
              <Area
                type="monotone"
                dataKey="peak_1rm"
                stroke="#FF2E4C"
                strokeWidth={2.5}
                fill="url(#vantyxCrimsonFill)"
                dot={{ r: 3.5, fill: "#FF2E4C", stroke: "#09090B", strokeWidth: 1.5 }}
                activeDot={{ r: 5, fill: "#FF2E4C", stroke: "#FAFAFA", strokeWidth: 1.5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* All-Time PR Leaderboard */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="mb-3 flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#FF2E4C]" />
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            All-Time PR Board
          </h3>
        </div>

        <ul className="space-y-2">
          {strength.exercises.map((ex) => {
            const selected = ex.exercise_name === activeExercise.exercise_name;
            return (
              <li key={ex.exercise_name}>
                <button
                  type="button"
                  onClick={() => setSelectedName(ex.exercise_name)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                    selected
                      ? "border-[#FF2E4C]/50 bg-[#FF2E4C]/[0.08]"
                      : "border-[#222228] bg-[#18181C] hover:border-[#222228]/80"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#FAFAFA]">
                      {ex.exercise_name}
                    </p>
                    <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                      Best: {ex.best_set_weight_kg}kg × {ex.best_set_reps} ·{" "}
                      {ex.session_count}{" "}
                      {ex.session_count === 1 ? "session" : "sessions"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-metric text-sm font-bold text-[#FF2E4C]">
                      {ex.best_1rm} kg
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                      est 1RM
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
