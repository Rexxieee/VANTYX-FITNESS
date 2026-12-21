"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Info,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ApiError, createStaple, deleteStaple } from "@/lib/api";
import type { StapleCategory, StapleFood } from "@/lib/types";

interface StaplesGridProps {
  staples: StapleFood[];
  loggingStapleId: string | null;
  onQuickLog: (staple: StapleFood, multiplier: number) => Promise<void>;
  onStapleCreated: (staple: StapleFood) => void;
  onStapleDeleted: (stapleId: string) => void;
}

const CATEGORIES: { value: "all" | StapleCategory; label: string }[] = [
  { value: "all", label: "All" },
  { value: "protein", label: "Protein" },
  { value: "carb", label: "Carb" },
  { value: "combo", label: "Combo" },
  { value: "other", label: "Other" },
];

const MULTIPLIERS = [0.5, 1, 1.5, 2] as const;

export function StaplesGrid({
  staples,
  loggingStapleId,
  onQuickLog,
  onStapleCreated,
  onStapleDeleted,
}: StaplesGridProps) {
  const [category, setCategory] = useState<"all" | StapleCategory>("all");
  const [multiplier, setMultiplier] = useState<number>(1);
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Add Custom Staple modal state
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [name, setName] = useState("");
  const [customCategory, setCustomCategory] = useState<StapleCategory>("protein");
  const [servingLabel, setServingLabel] = useState("");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [notes, setNotes] = useState("");
  const [savingCustom, setSavingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const filtered =
    category === "all"
      ? staples
      : staples.filter((item) => item.category === category);

  async function handleCreateCustom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCustomError(null);

    const parsedKcal = Math.round(Number(kcal));
    const parsedP = Number(protein);
    const parsedC = Number(carbs);
    const parsedF = Number(fat);

    if (!name.trim() || !servingLabel.trim()) {
      setCustomError("Name and serving label are required.");
      return;
    }
    if (
      !Number.isFinite(parsedKcal) ||
      parsedKcal < 0 ||
      parsedKcal > 20000 ||
      !Number.isFinite(parsedP) ||
      parsedP < 0 ||
      parsedP > 5000 ||
      !Number.isFinite(parsedC) ||
      parsedC < 0 ||
      parsedC > 5000 ||
      !Number.isFinite(parsedF) ||
      parsedF < 0 ||
      parsedF > 5000
    ) {
      setCustomError("Enter valid macro numbers (kcal 0–20,000; macros 0–5,000g).");
      return;
    }

    setSavingCustom(true);
    try {
      const created = await createStaple({
        name: name.trim(),
        category: customCategory,
        serving_label: servingLabel.trim(),
        kcal: parsedKcal,
        protein_g: Math.round(parsedP * 10) / 10,
        carbs_g: Math.round(parsedC * 10) / 10,
        fat_g: Math.round(parsedF * 10) / 10,
        notes: notes.trim() || null,
        is_favorite: true,
      });
      onStapleCreated(created);
      setName("");
      setServingLabel("");
      setKcal("");
      setProtein("");
      setCarbs("");
      setFat("");
      setNotes("");
      setShowCustomModal(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setCustomError(err.detail);
      } else {
        setCustomError("Failed to save custom staple.");
      }
    } finally {
      setSavingCustom(false);
    }
  }

  async function handleDeleteCustom(stapleId: string) {
    setDeleteError(null);
    setDeletingId(stapleId);
    try {
      await deleteStaple(stapleId);
      onStapleDeleted(stapleId);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError
          ? err.detail
          : "Failed to delete custom staple. Please try again."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#FAFAFA]">
            Local Staples Quick-Add
          </h2>
          <p className="text-[11px] text-[#A1A1AA]">
            1-tap Nigerian &amp; gym staples
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCustomModal(true)}
          className="flex shrink-0 items-center gap-1 rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-1.5 text-[11px] font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
        >
          <Plus className="h-3.5 w-3.5 text-[#FF2E4C]" />
          <span>Custom Staple</span>
        </button>
      </div>

      {/* Category Filter Chips */}
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => {
          const active = category === cat.value;
          return (
            <button
              key={cat.value}
              type="button"
              onClick={() => setCategory(cat.value)}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                  : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Portion Multiplier Bar */}
      <div className="mt-2.5 flex items-center justify-between rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
          Portion Size
        </span>
        <div className="flex items-center gap-1.5">
          {MULTIPLIERS.map((m) => {
            const active = multiplier === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setMultiplier(m)}
                className={`font-metric rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  active
                    ? "bg-[#FF2E4C] text-[#FAFAFA]"
                    : "bg-[#121215] text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                {m}×
              </button>
            );
          })}
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs text-[#FAFAFA]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
          <span>{deleteError}</span>
        </div>
      )}

      {/* 2-Column Mobile Grid */}
      {filtered.length === 0 ? (
        <p className="mt-3 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-5 text-center text-xs text-[#A1A1AA]">
          No staples in this category yet.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {filtered.map((item) => {
            const scaledKcal = Math.round(item.kcal * multiplier);
            const scaledP = Math.round(item.protein_g * multiplier * 10) / 10;
            const scaledC = Math.round(item.carbs_g * multiplier * 10) / 10;
            const scaledF = Math.round(item.fat_g * multiplier * 10) / 10;
            const isLogging = loggingStapleId === item.id;
            const isCustom = item.user_id !== null;
            const noteOpen = expandedNoteId === item.id;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#222228] bg-[#18181C] p-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-1">
                    <h3 className="line-clamp-2 text-xs font-bold leading-snug text-[#FAFAFA]">
                      {item.name}
                    </h3>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.notes && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedNoteId(noteOpen ? null : item.id)
                          }
                          aria-label={`View note for ${item.name}`}
                          className="text-[#A1A1AA] hover:text-[#F59E0B]"
                        >
                          <Info className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isCustom && (
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeleteCustom(item.id)}
                          aria-label={`Delete custom staple ${item.name}`}
                          className="text-[#A1A1AA] hover:text-[#FF2E4C] disabled:opacity-50"
                        >
                          {deletingId === item.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="mt-0.5 line-clamp-1 text-[10px] text-[#A1A1AA]">
                    {item.serving_label}
                  </p>

                  {noteOpen && item.notes && (
                    <p className="mt-1.5 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-1 text-[10px] leading-snug text-[#FAFAFA]">
                      {item.notes}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex items-end justify-between gap-1.5">
                  <div>
                    <p className="font-metric text-sm font-bold text-[#FAFAFA]">
                      {scaledKcal}{" "}
                      <span className="text-[10px] font-normal text-[#A1A1AA]">
                        kcal
                      </span>
                    </p>
                    <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                      <span className="text-[#22C55E]">{scaledP}P</span> ·{" "}
                      <span>{scaledC}C</span> ·{" "}
                      <span className="text-[#F59E0B]">{scaledF}F</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isLogging}
                    onClick={() => onQuickLog(item, multiplier)}
                    aria-label={`Log ${item.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FF2E4C] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-95 disabled:opacity-60"
                  >
                    {isLogging ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" strokeWidth={2.75} />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Staple Modal */}
      {showCustomModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-staple-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#222228] bg-[#121215] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3
                id="custom-staple-title"
                className="text-base font-bold text-[#FAFAFA]"
              >
                Add Custom Staple
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                aria-label="Close custom staple modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustom} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="staple_name"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                >
                  Food Name
                </label>
                <input
                  id="staple_name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Grilled Titus Fish"
                  className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="staple_serving"
                    className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Serving Label
                  </label>
                  <input
                    id="staple_serving"
                    type="text"
                    required
                    value={servingLabel}
                    onChange={(e) => setServingLabel(e.target.value)}
                    placeholder="e.g. 1 medium (~150g)"
                    className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="staple_category"
                    className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Category
                  </label>
                  <select
                    id="staple_category"
                    value={customCategory}
                    onChange={(e) =>
                      setCustomCategory(e.target.value as StapleCategory)
                    }
                    className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  >
                    <option value="protein">Protein</option>
                    <option value="carb">Carb</option>
                    <option value="combo">Combo</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label
                    htmlFor="staple_kcal"
                    className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Kcal
                  </label>
                  <input
                    id="staple_kcal"
                    type="number"
                    min="0"
                    max="20000"
                    required
                    value={kcal}
                    onChange={(e) => setKcal(e.target.value)}
                    placeholder="280"
                    className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staple_p"
                    className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-[#22C55E]"
                  >
                    Prot (g)
                  </label>
                  <input
                    id="staple_p"
                    type="number"
                    step="0.1"
                    min="0"
                    max="5000"
                    required
                    value={protein}
                    onChange={(e) => setProtein(e.target.value)}
                    placeholder="30"
                    className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staple_c"
                    className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Carb (g)
                  </label>
                  <input
                    id="staple_c"
                    type="number"
                    step="0.1"
                    min="0"
                    max="5000"
                    required
                    value={carbs}
                    onChange={(e) => setCarbs(e.target.value)}
                    placeholder="0"
                    className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staple_f"
                    className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-[#F59E0B]"
                  >
                    Fat (g)
                  </label>
                  <input
                    id="staple_f"
                    type="number"
                    step="0.1"
                    min="0"
                    max="5000"
                    required
                    value={fat}
                    onChange={(e) => setFat(e.target.value)}
                    placeholder="16"
                    className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="staple_notes"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                >
                  Notes (Optional)
                </label>
                <input
                  id="staple_notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional prep or portion note"
                  className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                />
              </div>

              {customError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs text-[#FAFAFA]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
                  <span>{customError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={savingCustom}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] hover:bg-[#E11D48] disabled:opacity-60"
              >
                {savingCustom ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Staple</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
