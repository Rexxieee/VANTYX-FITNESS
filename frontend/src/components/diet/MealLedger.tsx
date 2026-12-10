"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Trash2,
  Utensils,
} from "lucide-react";
import type { MealLog, MealSource } from "@/lib/types";

interface MealLedgerProps {
  meals: MealLog[];
  deletingMealId: string | null;
  onDeleteMeal: (mealId: string) => Promise<void>;
}

const SOURCE_STYLES: Record<MealSource, { label: string; classes: string }> = {
  vision: {
    label: "VISION",
    classes: "border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.14] text-[#FF2E4C]",
  },
  text: {
    label: "TEXT",
    classes: "border-[#F59E0B]/35 bg-[#F59E0B]/15 text-[#F59E0B]",
  },
  staple: {
    label: "STAPLE",
    classes: "border-[#22C55E]/35 bg-[#22C55E]/15 text-[#22C55E]",
  },
};

export function MealLedger({
  meals,
  deletingMealId,
  onDeleteMeal,
}: MealLedgerProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Utensils className="h-4 w-4 text-[#A1A1AA]" />
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            Meal Ledger
          </h2>
        </div>
        <span className="font-metric text-[11px] text-[#A1A1AA]">
          {meals.length} {meals.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      {meals.length === 0 ? (
        <p className="rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-5 text-center text-xs text-[#A1A1AA]">
          No meals logged for this date yet. Snap a plate or tap a staple above.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {meals.map((meal) => {
            const badge = SOURCE_STYLES[meal.source];
            const isExpanded = expandedId === meal.id;
            const isDeleting = deletingMealId === meal.id;

            return (
              <li
                key={meal.id}
                className="rounded-xl border border-[#222228] bg-[#18181C] p-3"
              >
                <div className="flex items-start gap-3">
                  {meal.photo_url && (
                    <img
                      src={meal.photo_url}
                      alt={meal.meal_name}
                      className="h-12 w-12 shrink-0 rounded-lg border border-[#222228] object-cover"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#FAFAFA]">
                          {meal.meal_name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          <span className="font-metric text-xs font-bold text-[#FAFAFA]">
                            {meal.kcal} kcal
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => onDeleteMeal(meal.id)}
                        aria-label={`Delete ${meal.meal_name}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-50"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="font-metric text-[11px] text-[#A1A1AA]">
                        <span className="text-[#22C55E]">
                          {meal.protein_g}g P
                        </span>{" "}
                        · <span>{meal.carbs_g}g C</span> ·{" "}
                        <span className="text-[#F59E0B]">{meal.fat_g}g F</span>
                      </p>

                      {meal.ai_notes && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId(isExpanded ? null : meal.id)
                          }
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
                        >
                          <span>Notes</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>

                    {isExpanded && meal.ai_notes && (
                      <p className="mt-2 rounded-lg border border-[#222228] bg-[#121215] px-2.5 py-2 text-[11px] leading-relaxed text-[#A1A1AA]">
                        {meal.ai_notes}
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
