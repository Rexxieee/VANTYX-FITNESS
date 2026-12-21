"use client";

/* eslint-disable @next/next/no-img-element */

import { useState, type FormEvent } from "react";
import { AlertCircle, Check, Loader2, Sparkles, X } from "lucide-react";
import { ApiError, createMealLog } from "@/lib/api";
import type { MealAnalysisPreview, MealLog } from "@/lib/types";

interface MealConfirmModalProps {
  preview: MealAnalysisPreview;
  loggedDate: string;
  onConfirmed: (meal: MealLog) => void;
  onClose: () => void;
}

const CONFIDENCE_STYLES = {
  high: "border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]",
  medium: "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]",
  low: "border-[#FF2E4C]/40 bg-[#FF2E4C]/15 text-[#FF2E4C]",
} as const;

export function MealConfirmModal({
  preview,
  loggedDate,
  onConfirmed,
  onClose,
}: MealConfirmModalProps) {
  const [mealName, setMealName] = useState(preview.meal_name);
  const [kcal, setKcal] = useState(String(preview.kcal));
  const [protein, setProtein] = useState(String(preview.protein_g));
  const [carbs, setCarbs] = useState(String(preview.carbs_g));
  const [fat, setFat] = useState(String(preview.fat_g));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsedKcal = Math.round(Number(kcal));
    const parsedProtein = Number(protein);
    const parsedCarbs = Number(carbs);
    const parsedFat = Number(fat);

    if (!mealName.trim()) {
      setError("Enter a meal name.");
      return;
    }
    if (!Number.isFinite(parsedKcal) || parsedKcal < 0) {
      setError("Enter valid calories.");
      return;
    }
    if (
      !Number.isFinite(parsedProtein) ||
      parsedProtein < 0 ||
      !Number.isFinite(parsedCarbs) ||
      parsedCarbs < 0 ||
      !Number.isFinite(parsedFat) ||
      parsedFat < 0
    ) {
      setError("Enter valid non-negative macro numbers.");
      return;
    }

    setSaving(true);
    try {
      const saved = await createMealLog({
        logged_date: loggedDate,
        meal_name: mealName.trim(),
        kcal: parsedKcal,
        protein_g: Math.round(parsedProtein * 10) / 10,
        carbs_g: Math.round(parsedCarbs * 10) / 10,
        fat_g: Math.round(parsedFat * 10) / 10,
        photo_path: preview.photo_path,
        source: preview.source,
        ai_notes: preview.ai_notes,
      });
      onConfirmed(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to log meal. Please try again.");
      }
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-confirm-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#222228] bg-[#121215] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
                <Sparkles className="h-3 w-3" />
                {preview.source === "vision" ? "VISION AI" : "TEXT AI"}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  CONFIDENCE_STYLES[preview.confidence]
                }`}
              >
                {preview.confidence} CONFIDENCE
              </span>
            </div>
            <h2
              id="meal-confirm-title"
              className="mt-2 text-base font-bold text-[#FAFAFA]"
            >
              Review &amp; Confirm Meal
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {preview.photo_preview_url && (
          <div className="mt-4 overflow-hidden rounded-xl border border-[#222228] bg-[#18181C]">
            <img
              src={preview.photo_preview_url}
              alt="Analyzed meal plate"
              className="h-40 w-full object-cover"
            />
          </div>
        )}

        {preview.ai_notes && (
          <div className="mt-3.5 rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-xs leading-relaxed text-[#A1A1AA]">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FAFAFA]">
              AI Portion Notes:{" "}
            </span>
            {preview.ai_notes}
          </div>
        )}

        <form onSubmit={handleConfirm} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="confirm_meal_name"
              className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
            >
              Meal Name
            </label>
            <input
              id="confirm_meal_name"
              type="text"
              required
              value={mealName}
              onChange={(e) => setMealName(e.target.value)}
              className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm font-medium text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="confirm_kcal"
                className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Calories (kcal)
              </label>
              <input
                id="confirm_kcal"
                type="number"
                inputMode="numeric"
                min="0"
                required
                value={kcal}
                onChange={(e) => setKcal(e.target.value)}
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm font-bold text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="confirm_protein"
                className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#22C55E]"
              >
                Protein (g)
              </label>
              <input
                id="confirm_protein"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                required
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm font-bold text-[#22C55E] focus:border-[#FF2E4C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="confirm_carbs"
                className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Carbs (g)
              </label>
              <input
                id="confirm_carbs"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                required
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm font-bold text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="confirm_fat"
                className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#F59E0B]"
              >
                Fat (g)
              </label>
              <input
                id="confirm_fat"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                required
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm font-bold text-[#F59E0B] focus:border-[#FF2E4C] focus:outline-none"
              />
            </div>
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

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#222228] bg-[#18181C] px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>LOGGING...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" strokeWidth={2.75} />
                  <span>CONFIRM &amp; LOG MEAL</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
