"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Apple,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  Loader2,
  Plus,
  ShoppingBasket,
  Sparkles,
  Utensils,
  Zap,
} from "lucide-react";
import { ApiError, generateMealPlan } from "@/lib/api";
import type {
  DailyDietSummary,
  GroceryListItem,
  MealLog,
  MealPlanEntry,
  MealPlanMode,
  MealPlanResponse,
} from "@/lib/types";

interface MealPlanSectionProps {
  userId: string | null;
  selectedDate: string;
  summary: DailyDietSummary | null;
  onLogEntry: (entry: MealPlanEntry) => Promise<MealLog | null>;
}

type LoggedEntriesMap = Record<string, string>; // entryId -> mealLogId (or "" for legacy)

interface PersistedMealPlanState {
  plan: MealPlanResponse;
  preferences: string;
  generatedAt: string;
  loggedByDate: Record<string, LoggedEntriesMap | string[]>;
}

function normalizeLoggedByDate(
  raw: Record<string, LoggedEntriesMap | string[]> | undefined
): Record<string, LoggedEntriesMap> {
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, LoggedEntriesMap> = {};
  for (const [dt, val] of Object.entries(raw)) {
    if (Array.isArray(val)) {
      const map: LoggedEntriesMap = {};
      for (const entryId of val) {
        if (typeof entryId === "string") map[entryId] = "";
      }
      result[dt] = map;
    } else if (val && typeof val === "object") {
      const map: LoggedEntriesMap = {};
      for (const [k, v] of Object.entries(val)) {
        if (typeof v === "string") map[k] = v;
      }
      result[dt] = map;
    }
  }
  return result;
}

const QUICK_CHIPS = [
  "Budget-Friendly",
  "High Protein",
  "Quick Prep",
  "No Fish",
  "Gym Day",
] as const;

const GROCERY_CATEGORY_ORDER = [
  "Proteins",
  "Carbs & Staples",
  "Fruits & Hydration",
  "Extras",
] as const;

function planStorageKey(userId: string): string {
  return `vantyx_meal_plan_v1:${userId}`;
}

function groceryStorageKey(userId: string): string {
  return `vantyx_meal_plan_grocery_v1:${userId}`;
}

function groceryItemKey(item: GroceryListItem): string {
  return `${item.category.trim().toLowerCase()}::${item.item.trim().toLowerCase()}`;
}

function parsePreferenceTokens(input: string): string[] {
  return input
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function hasPreferenceChip(input: string, chip: string): boolean {
  const target = chip.toLowerCase();
  return parsePreferenceTokens(input).some(
    (token) => token.toLowerCase() === target
  );
}

function togglePreferenceChip(input: string, chip: string): string {
  const tokens = parsePreferenceTokens(input);
  const target = chip.toLowerCase();
  const exists = tokens.some((token) => token.toLowerCase() === target);
  if (exists) {
    return tokens
      .filter((token) => token.toLowerCase() !== target)
      .join(", ");
  }
  return [...tokens, chip].join(", ");
}

interface PlanEntryCardProps {
  entry: MealPlanEntry;
  variant: "meal" | "fruit" | "snack";
  actionLabel: string;
  isLogging: boolean;
  isLogged: boolean;
  onLog: (entry: MealPlanEntry) => void;
}

function PlanEntryCard({
  entry,
  variant,
  actionLabel,
  isLogging,
  isLogged,
  onLog,
}: PlanEntryCardProps) {
  const isFruit = variant === "fruit";
  const isSnack = variant === "snack";

  const primaryBadgeClass = isFruit
    ? "border-[#22C55E]/35 bg-[#22C55E]/15 text-[#22C55E]"
    : isSnack
      ? "border-[#F59E0B]/35 bg-[#F59E0B]/15 text-[#F59E0B]"
      : "border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.14] text-[#FF2E4C]";

  return (
    <article className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${primaryBadgeClass}`}
          >
            {isFruit ? entry.timing || entry.slot : entry.slot}
          </span>
          {!isFruit && entry.timing && (
            <span className="rounded-md border border-[#222228] bg-[#121215] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {entry.timing}
            </span>
          )}
        </div>

        <span className="font-metric shrink-0 text-xs font-bold text-[#FAFAFA]">
          {entry.calories} <span className="text-[10px] font-normal text-[#A1A1AA]">kcal</span>
        </span>
      </div>

      <h3 className="mt-2 text-sm font-bold leading-snug text-[#FAFAFA]">
        {entry.name}
      </h3>

      <p className="mt-1 text-xs leading-relaxed text-[#E4E4E7]">
        {entry.portions}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-metric text-[11px]">
        <span className="rounded-md border border-[#22C55E]/25 bg-[#22C55E]/10 px-1.5 py-0.5 font-semibold text-[#22C55E]">
          {entry.protein_g}g P
        </span>
        <span className="rounded-md border border-[#222228] bg-[#121215] px-1.5 py-0.5 text-[#FAFAFA]">
          {entry.carbs_g}g C
        </span>
        <span className="rounded-md border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[#F59E0B]">
          {entry.fat_g}g F
        </span>
        <span className="rounded-md border border-[#222228] bg-[#121215] px-1.5 py-0.5 text-[#A1A1AA]">
          {entry.calories} kcal
        </span>
      </div>

      {entry.why_it_helps && (
        <p className="mt-2 text-[11px] leading-relaxed text-[#A1A1AA]">
          {entry.why_it_helps}
        </p>
      )}

      <div className="mt-3">
        <button
          type="button"
          disabled={isLogging || isLogged}
          onClick={() => onLog(entry)}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] transition-colors ${
            isLogged
              ? "border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]"
              : isFruit
                ? "border-[#22C55E]/35 bg-[#121215] text-[#FAFAFA] hover:border-[#22C55E] hover:bg-[#22C55E]/15"
                : "border-[#222228] bg-[#121215] text-[#FAFAFA] hover:border-[#FF2E4C] hover:bg-[#FF2E4C]/[0.14]"
          } disabled:cursor-default`}
        >
          {isLogging ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF2E4C]" />
              <span>Logging...</span>
            </>
          ) : isLogged ? (
            <span>Logged ✓</span>
          ) : (
            <>
              <Plus
                className={`h-3.5 w-3.5 ${isFruit ? "text-[#22C55E]" : "text-[#FF2E4C]"}`}
                strokeWidth={2.75}
              />
              <span>{actionLabel}</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
}

export function MealPlanSection({
  userId,
  selectedDate,
  summary,
  onLogEntry,
}: MealPlanSectionProps) {
  const [preferences, setPreferences] = useState("");
  const [plan, setPlan] = useState<MealPlanResponse | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loggedByDate, setLoggedByDate] = useState<
    Record<string, LoggedEntriesMap>
  >({});
  const [checkedGroceryKeys, setCheckedGroceryKeys] = useState<string[]>([]);
  const [groceryOpen, setGroceryOpen] = useState(true);

  const [generatingMode, setGeneratingMode] = useState<MealPlanMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loggingEntryId, setLoggingEntryId] = useState<string | null>(null);
  const [hydratedForUser, setHydratedForUser] = useState<string | null>(null);

  // Hydrate user-scoped plan & grocery checklist from localStorage
  useEffect(() => {
    if (!userId) return;

    try {
      const rawPlan = window.localStorage.getItem(planStorageKey(userId));
      if (rawPlan) {
        const parsed = JSON.parse(rawPlan) as PersistedMealPlanState;
        if (parsed && parsed.plan && Array.isArray(parsed.plan.meals)) {
          setPlan(parsed.plan);
          setPreferences(parsed.preferences ?? "");
          setGeneratedAt(parsed.generatedAt ?? null);
          setLoggedByDate(normalizeLoggedByDate(parsed.loggedByDate));
        }
      } else {
        setPlan(null);
        setGeneratedAt(null);
        setLoggedByDate({});
      }

      const rawGrocery = window.localStorage.getItem(groceryStorageKey(userId));
      if (rawGrocery) {
        const parsedGrocery = JSON.parse(rawGrocery);
        if (Array.isArray(parsedGrocery)) {
          setCheckedGroceryKeys(
            parsedGrocery.filter((k): k is string => typeof k === "string")
          );
        }
      } else {
        setCheckedGroceryKeys([]);
      }
    } catch {
      // Ignore corrupt or unavailable localStorage
    } finally {
      setHydratedForUser(userId);
    }
  }, [userId]);

  // Persist meal plan state whenever it updates for this user
  useEffect(() => {
    if (!userId || hydratedForUser !== userId || !plan) return;
    try {
      const payload: PersistedMealPlanState = {
        plan,
        preferences,
        generatedAt: generatedAt ?? new Date().toISOString(),
        loggedByDate,
      };
      window.localStorage.setItem(
        planStorageKey(userId),
        JSON.stringify(payload)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [userId, hydratedForUser, plan, preferences, generatedAt, loggedByDate]);

  // Persist checked grocery items scoped by userId
  useEffect(() => {
    if (!userId || hydratedForUser !== userId) return;
    try {
      window.localStorage.setItem(
        groceryStorageKey(userId),
        JSON.stringify(checkedGroceryKeys)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [userId, hydratedForUser, checkedGroceryKeys]);

  // Reconcile logged plan entries with live Meal Ledger so deleted meals can be re-logged.
  const loggedIdsForSelectedDate = useMemo(() => {
    const entryMap = loggedByDate[selectedDate] ?? {};
    if (!summary || summary.date !== selectedDate) {
      return new Set(Object.keys(entryMap));
    }
    const activeMealIds = new Set(summary.meals.map((m) => m.id));
    const activeMealNames = new Set(
      summary.meals.map((m) => m.meal_name.trim().toLowerCase())
    );
    const planNameById = new Map<string, string>();
    if (plan) {
      for (const item of [...plan.meals, ...plan.fruits, ...plan.snacks]) {
        planNameById.set(item.id, item.name.slice(0, 200).trim().toLowerCase());
      }
    }

    const stillLogged = new Set<string>();
    for (const [entryId, mealLogId] of Object.entries(entryMap)) {
      if (mealLogId) {
        if (activeMealIds.has(mealLogId)) {
          stillLogged.add(entryId);
        }
      } else {
        const expectedName = planNameById.get(entryId);
        if (expectedName && activeMealNames.has(expectedName)) {
          stillLogged.add(entryId);
        }
      }
    }
    return stillLogged;
  }, [loggedByDate, selectedDate, summary, plan]);

  const groupedGroceryList = useMemo(() => {
    if (!plan || plan.grocery_list.length === 0) return [];
    const groups = new Map<string, GroceryListItem[]>();
    for (const cat of GROCERY_CATEGORY_ORDER) {
      groups.set(cat, []);
    }
    for (const item of plan.grocery_list) {
      const cat = item.category?.trim() || "Extras";
      const existing = groups.get(cat);
      if (existing) {
        existing.push(item);
      } else {
        groups.set(cat, [item]);
      }
    }
    return Array.from(groups.entries()).filter(([, items]) => items.length > 0);
  }, [plan]);

  const checkedSet = useMemo(
    () => new Set(checkedGroceryKeys),
    [checkedGroceryKeys]
  );

  const checkedGroceryCount = useMemo(() => {
    if (!plan) return 0;
    return plan.grocery_list.filter((item) =>
      checkedSet.has(groceryItemKey(item))
    ).length;
  }, [plan, checkedSet]);

  async function handleGenerate(mode: MealPlanMode) {
    setError(null);
    setGeneratingMode(mode);
    try {
      const trimmedPrefs = preferences.trim();
      const result = await generateMealPlan({
        mode,
        preferences: trimmedPrefs || null,
        target_date: selectedDate,
      });
      setPlan(result);
      setGeneratedAt(new Date().toISOString());
      setLoggedByDate({});
      setCheckedGroceryKeys([]);
      setGroceryOpen(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Could not generate your meal plan right now. Please try again.");
      }
    } finally {
      setGeneratingMode(null);
    }
  }

  async function handleLogPlanEntry(entry: MealPlanEntry) {
    setLoggingEntryId(entry.id);
    try {
      const created = await onLogEntry(entry);
      if (created) {
        setLoggedByDate((prev) => {
          const existing = prev[selectedDate] ?? {};
          return {
            ...prev,
            [selectedDate]: {
              ...existing,
              [entry.id]: created.id,
            },
          };
        });
      }
    } finally {
      setLoggingEntryId(null);
    }
  }

  function handleToggleGroceryItem(item: GroceryListItem) {
    const key = groceryItemKey(item);
    setCheckedGroceryKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  const isGenerating = generatingMode !== null;
  const liveRemainingKcal =
    summary && summary.targets.kcal > 0
      ? summary.remaining.kcal
      : plan?.remaining_calories ?? 0;
  const liveRemainingProtein =
    summary && summary.targets.protein_g > 0
      ? summary.remaining.protein_g
      : plan?.remaining_protein_g ?? 0;

  return (
    <div className="space-y-4">
      {/* Generator Controls Card */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              AI Meal &amp; Fruit Blueprint
            </h2>
            <p className="text-[11px] text-[#A1A1AA]">
              Exact portions, fruits, hydration &amp; weekly market list
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FF2E4C]">
            <Sparkles className="h-3 w-3" />
            2.5 PRO
          </span>
        </div>

        {/* Live Remaining Context Pill */}
        {summary && summary.targets.kcal > 0 && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-[11px]">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">
              Remaining Today
            </span>
            <span className="font-metric font-semibold text-[#FAFAFA]">
              {summary.remaining.kcal.toLocaleString()} kcal ·{" "}
              <span className="text-[#22C55E]">
                {summary.remaining.protein_g}g P
              </span>
            </span>
          </div>
        )}

        {/* Preferences / Budget / Pantry Box */}
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="meal_plan_preferences"
              className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]"
            >
              Preferences · Budget · Pantry
            </label>
            {preferences.trim() && (
              <button
                type="button"
                onClick={() => setPreferences("")}
                className="text-[10px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                Clear
              </button>
            )}
          </div>

          <textarea
            id="meal_plan_preferences"
            rows={2}
            value={preferences}
            onChange={(e) => setPreferences(e.target.value)}
            placeholder="e.g. Budget-friendly, no fish, or I have rice, eggs & bananas"
            className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
          />

          {/* 1-Tap Quick Chips */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CHIPS.map((chip) => {
              const active = hasPreferenceChip(preferences, chip);
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() =>
                    setPreferences((prev) => togglePreferenceChip(prev, chip))
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>

        {/* Error Feedback */}
        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2.5 text-xs text-[#FAFAFA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
            <span>{error}</span>
          </div>
        )}

        {/* Two Primary Actions */}
        <div className="mt-3.5 grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => handleGenerate("full_day")}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:opacity-60"
          >
            {generatingMode === "full_day" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Building Daily Plan...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Generate Daily Plan</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isGenerating}
            onClick={() => handleGenerate("eat_next")}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#222228] bg-[#18181C] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/55 hover:bg-[#1E1E24] active:scale-[0.99] disabled:opacity-60"
          >
            {generatingMode === "eat_next" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#FF2E4C]" />
                <span>Calculating Next Meal...</span>
              </>
            ) : (
              <>
                <Zap className="h-4 w-4 text-[#22C55E]" />
                <span>What Should I Eat Next?</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Stealth Dark Loading Skeleton */}
      {isGenerating && (
        <section
          aria-live="polite"
          className="space-y-3 rounded-2xl border border-[#222228] bg-[#121215] p-4"
        >
          <div className="flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#FF2E4C]" />
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#FAFAFA]">
                {generatingMode === "eat_next"
                  ? "Sizing Your Next Meal..."
                  : "Crafting Your Daily Blueprint..."}
              </p>
              <p className="text-[11px] text-[#A1A1AA]">
                Gemini 2.5 Pro is dialing in portions, macros, fruits &amp; hydration
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="h-16 animate-pulse rounded-xl border border-[#222228] bg-[#18181C]" />
            <div className="h-16 animate-pulse rounded-xl border border-[#222228] bg-[#18181C]" />
            <div className="h-16 animate-pulse rounded-xl border border-[#222228] bg-[#18181C]" />
          </div>
          <div className="space-y-2.5">
            <div className="h-28 animate-pulse rounded-xl border border-[#222228] bg-[#18181C]" />
            <div className="h-24 animate-pulse rounded-xl border border-[#222228] bg-[#18181C]" />
          </div>
        </section>
      )}

      {/* Empty Prompt State */}
      {!isGenerating && !plan && (
        <section className="rounded-2xl border border-dashed border-[#222228] bg-[#121215] px-5 py-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#222228] bg-[#18181C]">
            <Utensils className="h-5 w-5 text-[#FF2E4C]" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-[#FAFAFA]">
            No Meal Blueprint Yet
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
            Generate a full-day Nigerian &amp; gym staple plan with fruits and a
            weekly market list, or ask what to eat next to close today&apos;s
            macro gap.
          </p>
        </section>
      )}

      {/* Rendered Blueprint */}
      {!isGenerating && plan && (
        <>
          {/* Daily Summary Strip */}
          <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]">
                  {plan.mode === "eat_next" ? "Eat Next" : "Full Day"}
                </span>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {plan.goal_label}
                </span>
              </div>
              {generatedAt && (
                <span className="font-metric text-[10px] text-[#A1A1AA]">
                  Saved locally
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {plan.mode === "eat_next" ? "Kcal Left" : "Target Kcal"}
                </p>
                <p className="font-metric mt-1 text-base font-bold text-[#FAFAFA]">
                  {(plan.mode === "eat_next"
                    ? liveRemainingKcal
                    : plan.target_calories
                  ).toLocaleString()}
                </p>
                <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                  {plan.mode === "eat_next"
                    ? `/ ${plan.target_calories.toLocaleString()}`
                    : `${liveRemainingKcal.toLocaleString()} left`}
                </p>
              </div>

              <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {plan.mode === "eat_next" ? "Prot Left" : "Protein Goal"}
                </p>
                <p className="font-metric mt-1 text-base font-bold text-[#22C55E]">
                  {plan.mode === "eat_next"
                    ? `${liveRemainingProtein}g`
                    : `${plan.target_protein_g}g`}
                </p>
                <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                  {plan.mode === "eat_next"
                    ? `/ ${plan.target_protein_g}g`
                    : `${liveRemainingProtein}g left`}
                </p>
              </div>

              <div className="rounded-xl border border-[#222228] bg-[#18181C] p-2.5">
                <div className="flex items-center gap-1">
                  <Droplets className="h-3 w-3 text-sky-400" />
                  <p className="text-[9px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Water Goal
                  </p>
                </div>
                <p className="font-metric mt-1 text-base font-bold text-[#FAFAFA]">
                  {plan.water_target_liters.toFixed(1)}{" "}
                  <span className="text-xs font-normal text-[#A1A1AA]">L</span>
                </p>
                <p className="mt-0.5 text-[10px] text-[#A1A1AA]">Daily fluid</p>
              </div>
            </div>

            {plan.coach_tip && (
              <div className="mt-3 rounded-xl border border-[#FF2E4C]/25 bg-[#FF2E4C]/[0.07] px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-[#FF2E4C]" />
                  <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#FF2E4C]">
                    Coach Tip
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#FAFAFA]">
                  {plan.coach_tip}
                </p>
              </div>
            )}
          </section>

          {/* Meals Section */}
          {plan.meals.length > 0 && (
            <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-[#FF2E4C]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#FAFAFA]">
                    {plan.mode === "eat_next" ? "Recommended Next Meals" : "Daily Meals"}
                  </h2>
                </div>
                <span className="font-metric text-[11px] text-[#A1A1AA]">
                  {plan.meals.length} {plan.meals.length === 1 ? "meal" : "meals"}
                </span>
              </div>

              <div className="space-y-2.5">
                {plan.meals.map((meal) => (
                  <PlanEntryCard
                    key={meal.id}
                    entry={meal}
                    variant="meal"
                    actionLabel="Log Meal"
                    isLogging={loggingEntryId === meal.id}
                    isLogged={loggedIdsForSelectedDate.has(meal.id)}
                    onLog={handleLogPlanEntry}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Fruits & Micronutrients Section */}
          {plan.fruits.length > 0 && (
            <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Apple className="h-4 w-4 text-[#22C55E]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#22C55E]">
                    Fruits &amp; Micronutrients
                  </h2>
                </div>
                <span className="font-metric text-[11px] text-[#A1A1AA]">
                  {plan.fruits.length} {plan.fruits.length === 1 ? "pick" : "picks"}
                </span>
              </div>

              <div className="space-y-2.5">
                {plan.fruits.map((fruit) => (
                  <PlanEntryCard
                    key={fruit.id}
                    entry={fruit}
                    variant="fruit"
                    actionLabel="Log Fruit"
                    isLogging={loggingEntryId === fruit.id}
                    isLogged={loggedIdsForSelectedDate.has(fruit.id)}
                    onLog={handleLogPlanEntry}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Protein Snacks & Top-Ups Section */}
          {plan.snacks.length > 0 && (
            <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-[#F59E0B]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#FAFAFA]">
                    Protein Snacks &amp; Top-Ups
                  </h2>
                </div>
                <span className="font-metric text-[11px] text-[#A1A1AA]">
                  {plan.snacks.length} {plan.snacks.length === 1 ? "snack" : "snacks"}
                </span>
              </div>

              <div className="space-y-2.5">
                {plan.snacks.map((snack) => (
                  <PlanEntryCard
                    key={snack.id}
                    entry={snack}
                    variant="snack"
                    actionLabel="Log Snack"
                    isLogging={loggingEntryId === snack.id}
                    isLogged={loggedIdsForSelectedDate.has(snack.id)}
                    onLog={handleLogPlanEntry}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Weekly Market / Grocery List Collapsible Accordion */}
          {groupedGroceryList.length > 0 && (
            <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
              <button
                type="button"
                aria-expanded={groceryOpen}
                onClick={() => setGroceryOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2">
                  <ShoppingBasket className="h-4 w-4 text-[#FF2E4C]" />
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#FAFAFA]">
                      Weekly Market / Grocery List
                    </h2>
                    <p className="font-metric mt-0.5 text-[10px] text-[#A1A1AA]">
                      {checkedGroceryCount} / {plan.grocery_list.length} items ticked
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {checkedGroceryCount === plan.grocery_list.length &&
                    plan.grocery_list.length > 0 && (
                      <span className="rounded-md bg-[#22C55E] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#09090B]">
                        DONE
                      </span>
                    )}
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA]">
                    {groceryOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </div>
              </button>

              {groceryOpen && (
                <div className="mt-3.5 space-y-3 border-t border-[#222228] pt-3.5">
                  {checkedGroceryCount > 0 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setCheckedGroceryKeys([])}
                        className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA] hover:text-[#FAFAFA]"
                      >
                        Reset ticks
                      </button>
                    </div>
                  )}

                  {groupedGroceryList.map(([category, items]) => (
                    <div key={category} className="space-y-1.5">
                      <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#A1A1AA]">
                        {category}
                      </h3>
                      <ul className="space-y-1.5">
                        {items.map((item) => {
                          const key = groceryItemKey(item);
                          const isChecked = checkedSet.has(key);
                          return (
                            <li key={key}>
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={isChecked}
                                onClick={() => handleToggleGroceryItem(item)}
                                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                                  isChecked
                                    ? "border-[#22C55E]/30 bg-[#22C55E]/[0.08]"
                                    : "border-[#222228] bg-[#18181C] hover:border-[#2E2E36]"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span
                                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                      isChecked
                                        ? "border-[#22C55E] bg-[#22C55E] text-[#09090B]"
                                        : "border-[#3F3F46] bg-[#121215]"
                                    }`}
                                  >
                                    {isChecked && (
                                      <Check className="h-3 w-3" strokeWidth={3} />
                                    )}
                                  </span>
                                  <span
                                    className={`truncate text-xs font-medium ${
                                      isChecked
                                        ? "text-[#A1A1AA] line-through"
                                        : "text-[#FAFAFA]"
                                    }`}
                                  >
                                    {item.item}
                                  </span>
                                </div>

                                <span className="font-metric shrink-0 rounded-md border border-[#222228] bg-[#121215] px-2 py-0.5 text-[10px] font-semibold text-[#A1A1AA]">
                                  {item.quantity}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
