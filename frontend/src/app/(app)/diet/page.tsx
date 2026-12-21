"use client";

/* eslint-disable @next/next/no-img-element */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarRange,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Sparkles,
  Utensils,
  X,
} from "lucide-react";
import {
  ApiError,
  analyzeMeal,
  cleanupUnconfirmedMealPhoto,
  createMealLog,
  deleteMealLog,
  getDailyDietSummary,
  getStaples,
} from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type {
  DailyDietSummary,
  MealAnalysisPreview,
  MealLog,
  MealPlanEntry,
  StapleFood,
} from "@/lib/types";
import { MealConfirmModal } from "@/components/diet/MealConfirmModal";
import { MealLedger } from "@/components/diet/MealLedger";
import { MealPlanSection } from "@/components/diet/MealPlanSection";
import { StaplesGrid } from "@/components/diet/StaplesGrid";

type DietTab = "log" | "plan";

function toLocalIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalIsoDate(dt);
}

function formatDateLabel(isoDate: string, todayIso: string): string {
  if (isoDate === todayIso) return "TODAY";
  if (isoDate === shiftIsoDate(todayIso, -1)) return "YESTERDAY";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  })
    .format(new Date(y, m - 1, d))
    .toUpperCase();
}

interface CompactBarProps {
  label: string;
  consumed: number;
  target: number;
  unit: string;
  barClass: string;
  valueClass: string;
}

function CompactMacroBar({
  label,
  consumed,
  target,
  unit,
  barClass,
  valueClass,
}: CompactBarProps) {
  const pct =
    target > 0 ? Math.min(100, Math.round((consumed / target) * 100)) : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="font-medium text-[#A1A1AA]">{label}</span>
        <span className="font-metric">
          <span className={`font-bold ${valueClass}`}>
            {consumed}
            {unit}
          </span>
          <span className="text-[#A1A1AA]">
            {" "}
            / {target}
            {unit}
          </span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#18181C]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function DietPage() {
  const todayIso = toLocalIsoDate(new Date());
  const [activeTab, setActiveTab] = useState<DietTab>("log");
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [userId, setUserId] = useState<string | null>(null);

  const [summary, setSummary] = useState<DailyDietSummary | null>(null);
  const [staples, setStaples] = useState<StapleFood[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingDate, setSyncingDate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  // AI Meal Scanner state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoLocalPreview, setPhotoLocalPreview] = useState<string | null>(
    null
  );
  const [description, setDescription] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysisPreview, setAnalysisPreview] =
    useState<MealAnalysisPreview | null>(null);

  // Quick-log & Ledger action state
  const [loggingStapleId, setLoggingStapleId] = useState<string | null>(null);
  const [deletingMealId, setDeletingMealId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  // Resolve authenticated user ID for user-scoped local meal plan persistence
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) {
        setUserId(session?.user?.id ?? null);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Clean up object URL on unmount / replacement
  useEffect(() => {
    return () => {
      if (photoLocalPreview) {
        URL.revokeObjectURL(photoLocalPreview);
      }
    };
  }, [photoLocalPreview]);

  const loadDietData = useCallback(async (dateStr: string) => {
    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    } else {
      setSyncingDate(true);
    }
    setError(null);

    const [summaryRes, staplesRes] = await Promise.allSettled([
      getDailyDietSummary(dateStr),
      hasLoadedOnceRef.current ? Promise.resolve(null) : getStaples(),
    ]);

    if (seq !== loadSeqRef.current) return;

    if (staplesRes.status === "fulfilled" && staplesRes.value !== null) {
      setStaples(staplesRes.value);
    }

    if (summaryRes.status === "fulfilled") {
      setSummary(summaryRes.value);
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setSyncingDate(false);
      return;
    }

    const reason = summaryRes.reason;
    setError(
      reason instanceof Error ? reason.message : "Failed to load Diet Hub."
    );
    setLoading(false);
    setSyncingDate(false);
  }, []);

  useEffect(() => {
    loadDietData(selectedDate);
  }, [selectedDate, loadDietData]);

  const refreshSummary = useCallback(async () => {
    try {
      const updated = await getDailyDietSummary(selectedDate);
      setSummary(updated);
    } catch {
      // Keep current summary if background refresh fails
    }
  }, [selectedDate]);

  function handlePhotoSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzeError(null);
    if (photoLocalPreview) {
      URL.revokeObjectURL(photoLocalPreview);
    }
    setPhotoFile(file);
    setPhotoLocalPreview(URL.createObjectURL(file));
  }

  function clearPhoto() {
    if (photoLocalPreview) {
      URL.revokeObjectURL(photoLocalPreview);
    }
    setPhotoFile(null);
    setPhotoLocalPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleAnalyzeSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAnalyzeError(null);

    const trimmedDesc = description.trim();
    if (!photoFile && !trimmedDesc) {
      setAnalyzeError("Snap a plate photo or type what you ate first.");
      return;
    }

    const formData = new FormData();
    if (trimmedDesc) {
      formData.append("description", trimmedDesc);
    }
    if (photoFile) {
      formData.append("photo", photoFile);
    }

    setAnalyzing(true);
    try {
      const preview = await analyzeMeal(formData);
      setAnalysisPreview(preview);
    } catch (err) {
      if (err instanceof ApiError) {
        setAnalyzeError(err.detail);
      } else {
        setAnalyzeError(
          "Could not analyze meal right now. Retry or log via staples below."
        );
      }
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleMealConfirmed() {
    const loggedName = analysisPreview?.meal_name ?? "Meal";
    setAnalysisPreview(null);
    setDescription("");
    clearPhoto();
    await refreshSummary();
    showToast(`Logged ${loggedName}`);
  }

  function handleCancelMealConfirm() {
    if (analysisPreview?.photo_path) {
      void cleanupUnconfirmedMealPhoto(analysisPreview.photo_path).catch(
        () => {}
      );
    }
    setAnalysisPreview(null);
  }

  async function handleQuickLogStaple(staple: StapleFood, multiplier: number) {
    setLoggingStapleId(staple.id);
    try {
      const labelSuffix = multiplier === 1 ? "" : ` (${multiplier}×)`;
      const safeBaseName = staple.name.slice(
        0,
        Math.max(1, 200 - labelSuffix.length)
      );
      await createMealLog({
        logged_date: selectedDate,
        meal_name: `${safeBaseName}${labelSuffix}`,
        kcal: Math.round(staple.kcal * multiplier),
        protein_g: Math.round(staple.protein_g * multiplier * 10) / 10,
        carbs_g: Math.round(staple.carbs_g * multiplier * 10) / 10,
        fat_g: Math.round(staple.fat_g * multiplier * 10) / 10,
        source: "staple",
        ai_notes: staple.notes,
      });
      await refreshSummary();
      showToast(`+${Math.round(staple.kcal * multiplier)} kcal · ${staple.name}`);
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.detail : "Failed to quick-log staple."
      );
    } finally {
      setLoggingStapleId(null);
    }
  }

  async function handleDeleteMeal(mealId: string) {
    setDeletingMealId(mealId);
    try {
      await deleteMealLog(mealId);
      await refreshSummary();
      showToast("Meal removed");
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.detail : "Failed to delete meal."
      );
    } finally {
      setDeletingMealId(null);
    }
  }

  async function handleLogPlanEntry(
    entry: MealPlanEntry
  ): Promise<MealLog | null> {
    try {
      const noteParts = [
        `${entry.slot}${entry.timing ? ` (${entry.timing})` : ""}`,
        entry.portions,
        entry.why_it_helps,
      ].filter(Boolean);

      const created = await createMealLog({
        logged_date: selectedDate,
        meal_name: entry.name.slice(0, 200),
        kcal: Math.max(0, Math.round(entry.calories)),
        protein_g: Math.max(0, Math.round(entry.protein_g * 10) / 10),
        carbs_g: Math.max(0, Math.round(entry.carbs_g * 10) / 10),
        fat_g: Math.max(0, Math.round(entry.fat_g * 10) / 10),
        source: "text",
        ai_notes: noteParts.join(" · "),
      });
      await refreshSummary();
      showToast(`+${Math.round(entry.calories)} kcal · ${entry.name}`);
      return created;
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.detail
          : "Failed to log planned item."
      );
      return null;
    }
  }

  const isToday = selectedDate >= todayIso;
  const totals = summary?.totals ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const targets = summary?.targets ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const remaining = summary?.remaining ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const delta = summary?.delta ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

  const proteinHit = targets.protein_g > 0 && totals.protein_g >= targets.protein_g;
  const kcalOver = targets.kcal > 0 && delta.kcal < 0;

  return (
    <div className="space-y-4 px-4 py-5">
      {/* Header & Date Switcher */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
            <Utensils className="h-5 w-5 text-[#FF2E4C]" />
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#FF2E4C]">
              Nutrition Engine
            </p>
            <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
              Diet Hub
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#222228] bg-[#121215] p-1">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            aria-label="Previous day"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-[#18181C] hover:text-[#FAFAFA]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-metric min-w-[74px] text-center text-[11px] font-bold tracking-wider text-[#FAFAFA]">
            {syncingDate ? "..." : formatDateLabel(selectedDate, todayIso)}
          </span>
          <button
            type="button"
            disabled={isToday}
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
            aria-label="Next day"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-[#18181C] hover:text-[#FAFAFA] disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* 2-Tab Segmented Switcher */}
      <nav
        aria-label="Diet sections"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#222228] bg-[#121215] p-1.5"
      >
        <button
          type="button"
          onClick={() => setActiveTab("log")}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
            activeTab === "log"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          <Camera className="h-3.5 w-3.5" />
          <span>Log &amp; Vision</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("plan")}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
            activeTab === "plan"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          <CalendarRange className="h-3.5 w-3.5" />
          <span>Meal Plan</span>
        </button>
      </nav>

      {/* Instant Toast Feedback */}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/15 px-3.5 py-2.5 text-xs font-medium text-[#FAFAFA]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
          <span>{toast}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[55dvh] flex-col items-center justify-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#FF2E4C]" />
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#A1A1AA]">
            Syncing Nutrition
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#FF2E4C]/40 bg-[#121215] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Could Not Load Diet Hub
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA]">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadDietData(selectedDate)}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : activeTab === "plan" ? (
        <MealPlanSection
          userId={userId}
          selectedDate={selectedDate}
          summary={summary}
          onLogEntry={handleLogPlanEntry}
        />
      ) : (
        <>
          {/* Live Macro HUD Card */}
          <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className={`rounded-xl border p-3.5 ${
                  kcalOver
                    ? "border-[#FF2E4C]/45 bg-[#FF2E4C]/[0.12]"
                    : "border-[#222228] bg-[#18181C]"
                }`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {kcalOver ? "Calories Over" : "Calories Left"}
                </p>
                <p
                  className={`font-metric mt-1 text-2xl font-bold ${
                    kcalOver ? "text-[#FF2E4C]" : "text-[#FAFAFA]"
                  }`}
                >
                  {kcalOver
                    ? `+${Math.abs(delta.kcal).toLocaleString()}`
                    : remaining.kcal.toLocaleString()}
                  <span className="ml-1 text-xs font-normal text-[#A1A1AA]">
                    kcal
                  </span>
                </p>
              </div>

              <div
                className={`rounded-xl border p-3.5 ${
                  proteinHit
                    ? "border-[#22C55E]/45 bg-[#22C55E]/15"
                    : "border-[#222228] bg-[#18181C]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Protein Left
                  </p>
                  {proteinHit && (
                    <span className="rounded bg-[#22C55E] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#09090B]">
                      HIT
                    </span>
                  )}
                </div>
                <p
                  className={`font-metric mt-1 text-2xl font-bold ${
                    proteinHit ? "text-[#22C55E]" : "text-[#FAFAFA]"
                  }`}
                >
                  {proteinHit ? "0g" : `${remaining.protein_g}g`}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              <CompactMacroBar
                label="Calories"
                consumed={totals.kcal}
                target={targets.kcal}
                unit=" kcal"
                barClass={kcalOver ? "bg-[#FF2E4C]" : "bg-[#FF2E4C]"}
                valueClass={kcalOver ? "text-[#FF2E4C]" : "text-[#FAFAFA]"}
              />
              <CompactMacroBar
                label="Protein"
                consumed={totals.protein_g}
                target={targets.protein_g}
                unit="g"
                barClass="bg-[#22C55E]"
                valueClass="text-[#22C55E]"
              />
              <CompactMacroBar
                label="Carbs"
                consumed={totals.carbs_g}
                target={targets.carbs_g}
                unit="g"
                barClass="bg-[#FAFAFA]"
                valueClass="text-[#FAFAFA]"
              />
              <CompactMacroBar
                label="Fat"
                consumed={totals.fat_g}
                target={targets.fat_g}
                unit="g"
                barClass="bg-[#F59E0B]"
                valueClass="text-[#F59E0B]"
              />
            </div>
          </section>

          {/* AI Meal Scanner Card */}
          <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#FAFAFA]">
                  AI Meal Scanner
                </h2>
                <p className="text-[11px] text-[#A1A1AA]">
                  Snap your plate or describe your meal for macro estimates
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FF2E4C]">
                <Sparkles className="h-3 w-3" />
                GEMINI
              </span>
            </div>

            <form onSubmit={handleAnalyzeSubmit} className="mt-3.5 space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
                onChange={handlePhotoSelected}
                className="hidden"
              />

              {photoLocalPreview ? (
                <div className="relative overflow-hidden rounded-xl border border-[#222228] bg-[#18181C]">
                  <img
                    src={photoLocalPreview}
                    alt="Selected meal preview"
                    className="h-44 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={clearPhoto}
                    aria-label="Remove selected photo"
                    className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-[#FAFAFA] hover:bg-[#FF2E4C]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#222228] bg-[#18181C] px-4 py-4 text-xs font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/60"
                >
                  <Camera className="h-5 w-5 text-[#FF2E4C]" />
                  <span>Snap / Upload Plate Photo</span>
                </button>
              )}

              <div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., 1.5 cups rice, stew, 2 boiled eggs & fried plantain"
                  className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
                />
              </div>

              {analyzeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2.5 text-xs text-[#FAFAFA]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
                  <span>{analyzeError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={analyzing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.16em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:opacity-60"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>ANALYZING MEAL...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>ANALYZE MEAL</span>
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Nigerian Local Staples Quick-Add Grid */}
          <StaplesGrid
            staples={staples}
            loggingStapleId={loggingStapleId}
            onQuickLog={handleQuickLogStaple}
            onStapleCreated={(created) => {
              setStaples((prev) => [created, ...prev]);
              showToast(`Saved custom staple: ${created.name}`);
            }}
            onStapleDeleted={(id) => {
              setStaples((prev) => prev.filter((s) => s.id !== id));
              showToast("Custom staple deleted");
            }}
          />

          {/* Today's Meal Ledger */}
          <MealLedger
            meals={summary?.meals ?? []}
            deletingMealId={deletingMealId}
            onDeleteMeal={handleDeleteMeal}
          />
        </>
      )}

      {/* 1-Tap Review & Confirm Modal */}
      {analysisPreview && (
        <MealConfirmModal
          preview={analysisPreview}
          loggedDate={selectedDate}
          onConfirmed={handleMealConfirmed}
          onClose={handleCancelMealConfirm}
        />
      )}
    </div>
  );
}
