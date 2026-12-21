"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Bot,
  Camera,
  Dumbbell,
  Footprints,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Utensils,
} from "lucide-react";
import {
  ApiError,
  getActiveWorkoutSession,
  getActivitySummary,
  getDailyDietSummary,
  getProfile,
  getReminderStatus,
  getStaples,
  getWeeklyCheckins,
  getWeighIns,
  getWorkoutHistory,
  getWorkoutTemplates,
  logWeighIn,
} from "@/lib/api";
import {
  DEFAULT_REMINDER_SETTINGS,
  dispatchPendingBrowserNotifications,
  filterVisiblePendingItems,
  getTodayLocalIso,
  loadReminderSettings,
  type ReminderSettings,
} from "@/lib/reminders";
import { supabase } from "@/lib/supabase";
import type {
  ActiveWorkoutSession,
  ActivitySummary,
  DailyDietSummary,
  Goal,
  Profile,
  ReminderStatus,
  StapleFood,
  WeeklyCheckin,
  WeighInSummary,
  WorkoutHistoryItem,
  WorkoutTemplate,
} from "@/lib/types";
import { formatShortDate, pickNextTemplate } from "@/lib/workoutUtils";
import { ProfileForm } from "@/components/ProfileForm";
import { VantyxMark } from "@/components/VantyxMark";

const GOAL_LABELS: Record<Goal, string> = {
  cut: "CUT",
  lean_bulk: "LEAN BULK",
  recomp: "RECOMP",
};

function formatTodayDate(): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  })
    .format(new Date())
    .toUpperCase();
}

interface MacroBarProps {
  label: string;
  current: number;
  target: number;
  unit: string;
  barColorClass: string;
  accentTextClass: string;
  goalMetBadge?: boolean;
  overage?: number;
}

function MacroProgressBar({
  label,
  current,
  target,
  unit,
  barColorClass,
  accentTextClass,
  goalMetBadge = false,
  overage = 0,
}: MacroBarProps) {
  const safeTarget = Math.max(target, 1);
  const pct = Math.min(100, Math.round((current / safeTarget) * 100));
  const remaining = Math.max(0, Math.round((target - current) * 10) / 10);

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-[#FAFAFA]">{label}</span>
          {goalMetBadge && (
            <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#22C55E]">
              HIT
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-2">
          <span className={`font-metric font-semibold ${accentTextClass}`}>
            {current}
            {unit}
          </span>
          <span className="font-metric text-[#A1A1AA]">
            / {target}
            {unit}
          </span>
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-[#18181C]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex justify-end">
        {overage > 0 ? (
          <span className="font-metric text-[10px] font-semibold text-[#FF2E4C]">
            +{overage}
            {unit} over target
          </span>
        ) : goalMetBadge ? (
          <span className="font-metric text-[10px] font-semibold text-[#22C55E]">
            Target met
          </span>
        ) : (
          <span className="font-metric text-[10px] text-[#A1A1AA]">
            {remaining}
            {unit} remaining
          </span>
        )}
      </div>
    </div>
  );
}

export default function TodayDashboardPage() {
  const router = useRouter();
  const todayIso = getTodayLocalIso();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [staples, setStaples] = useState<StapleFood[]>([]);
  const [staplesLoaded, setStaplesLoaded] = useState(false);
  const [dietSummary, setDietSummary] = useState<DailyDietSummary | null>(null);
  const [weighInSummary, setWeighInSummary] = useState<WeighInSummary | null>(
    null
  );
  const [activeSession, setActiveSession] =
    useState<ActiveWorkoutSession | null>(null);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [history, setHistory] = useState<WorkoutHistoryItem[]>([]);
  const [latestCheckin, setLatestCheckin] = useState<WeeklyCheckin | null>(
    null
  );
  const [activitySummary, setActivitySummary] =
    useState<ActivitySummary | null>(null);
  const [reminderStatus, setReminderStatus] = useState<ReminderStatus | null>(
    null
  );
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(
    DEFAULT_REMINDER_SETTINGS
  );

  // Quick Morning Weigh-In state
  const [quickWeight, setQuickWeight] = useState("");
  const [editingWeighIn, setEditingWeighIn] = useState(false);
  const [savingWeighIn, setSavingWeighIn] = useState(false);
  const [weighInError, setWeighInError] = useState<string | null>(null);

  const [needsCalibration, setNeedsCalibration] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    const currentTodayIso = getTodayLocalIso();
    const [
      profileResult,
      staplesResult,
      dietResult,
      weighInResult,
      activeSessionResult,
      templatesResult,
      historyResult,
      checkinsResult,
      activityResult,
      reminderResult,
    ] = await Promise.allSettled([
      getProfile(),
      getStaples(),
      getDailyDietSummary(currentTodayIso),
      getWeighIns(14, currentTodayIso),
      getActiveWorkoutSession(),
      getWorkoutTemplates(),
      getWorkoutHistory(),
      getWeeklyCheckins(1),
      getActivitySummary(7, currentTodayIso),
      getReminderStatus(currentTodayIso, new Date().getHours()),
    ]);

    if (staplesResult.status === "fulfilled") {
      setStaples(staplesResult.value);
      setStaplesLoaded(true);
    } else {
      setStaplesLoaded(false);
    }

    if (dietResult.status === "fulfilled") {
      setDietSummary(dietResult.value);
    }
    if (weighInResult.status === "fulfilled") {
      setWeighInSummary(weighInResult.value);
      if (weighInResult.value.latest_weight_kg != null) {
        setQuickWeight(String(weighInResult.value.latest_weight_kg));
      }
    }
    if (activeSessionResult.status === "fulfilled") {
      setActiveSession(activeSessionResult.value);
    }
    if (templatesResult.status === "fulfilled") {
      setTemplates(templatesResult.value);
    }
    if (historyResult.status === "fulfilled") {
      setHistory(historyResult.value);
    }
    if (checkinsResult.status === "fulfilled") {
      setLatestCheckin(checkinsResult.value[0] ?? null);
    }
    if (activityResult.status === "fulfilled") {
      setActivitySummary(activityResult.value);
    }
    if (reminderResult.status === "fulfilled") {
      setReminderStatus(reminderResult.value);
    }

    if (profileResult.status === "fulfilled") {
      setProfile(profileResult.value);
      setNeedsCalibration(false);
      setLoading(false);
      return;
    }

    const reason = profileResult.reason;
    if (reason instanceof ApiError && reason.status === 404) {
      setProfile(null);
      setNeedsCalibration(true);
      setLoading(false);
      return;
    }

    if (reason instanceof ApiError && reason.status === 401) {
      await supabase.auth.signOut();
      router.replace("/login");
      return;
    }

    setError(
      reason instanceof Error
        ? reason.message
        : "Failed to load dashboard data."
    );
    setLoading(false);
  }, [router]);

  useEffect(() => {
    setReminderSettings(loadReminderSettings());
  }, []);

  useEffect(() => {
    if (reminderStatus) {
      void dispatchPendingBrowserNotifications(reminderStatus, reminderSettings);
    }
  }, [reminderStatus, reminderSettings]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function handleProfileSaved(saved: Profile) {
    setProfile(saved);
    setNeedsCalibration(false);
    setIsEditingProfile(false);
    const currentTodayIso = getTodayLocalIso();
    getDailyDietSummary(currentTodayIso)
      .then((summary) => setDietSummary(summary))
      .catch(() => {});
    getReminderStatus(currentTodayIso, new Date().getHours())
      .then((nextStatus) => setReminderStatus(nextStatus))
      .catch(() => {});
    if (!staplesLoaded) {
      getStaples()
        .then((items) => {
          setStaples(items);
          setStaplesLoaded(true);
        })
        .catch(() => {});
    }
  }

  async function handleQuickWeighIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setWeighInError(null);
    const parsed = Number(quickWeight);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500) {
      setWeighInError("Enter a valid weight in kg.");
      return;
    }

    setSavingWeighIn(true);
    try {
      await logWeighIn({
        weight_kg: Math.round(parsed * 100) / 100,
        weigh_date: todayIso,
      });
      const updated = await getWeighIns(14, todayIso);
      setWeighInSummary(updated);
      setEditingWeighIn(false);
      getReminderStatus(todayIso, new Date().getHours())
        .then((nextStatus) => setReminderStatus(nextStatus))
        .catch(() => {});
    } catch (err) {
      setWeighInError(
        err instanceof ApiError ? err.detail : "Failed to save weigh-in."
      );
    } finally {
      setSavingWeighIn(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[75dvh] flex-col items-center justify-center gap-3 px-6">
        <Loader2 className="h-6 w-6 animate-spin text-[#FF2E4C]" />
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#A1A1AA]">
          Syncing Today
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-4 py-10">
        <div className="rounded-2xl border border-[#FF2E4C]/40 bg-[#121215] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                API Connection Issue
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                {error}
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadDashboard}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA] hover:bg-[#E11D48]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl border border-[#222228] bg-[#18181C] px-4 py-2.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (needsCalibration || !profile || isEditingProfile) {
    return (
      <ProfileForm
        initialProfile={profile}
        onSaved={handleProfileSaved}
        onCancel={
          isEditingProfile ? () => setIsEditingProfile(false) : undefined
        }
      />
    );
  }

  const targetKcal = dietSummary?.targets.kcal || profile.target_kcal || 0;
  const targetProtein =
    dietSummary?.targets.protein_g || profile.target_protein_g || 0;
  const targetCarbs =
    dietSummary?.targets.carbs_g || profile.target_carbs_g || 0;
  const targetFat = dietSummary?.targets.fat_g || profile.target_fat_g || 0;

  const loggedKcal = dietSummary?.totals.kcal ?? 0;
  const loggedProtein = dietSummary?.totals.protein_g ?? 0;
  const loggedCarbs = dietSummary?.totals.carbs_g ?? 0;
  const loggedFat = dietSummary?.totals.fat_g ?? 0;

  const kcalOver =
    targetKcal > 0 && loggedKcal > targetKcal ? loggedKcal - targetKcal : 0;
  const proteinMet = targetProtein > 0 && loggedProtein >= targetProtein;
  const remainingKcal = Math.max(0, targetKcal - loggedKcal);

  const gymDays = profile.gym_days_per_week ?? 4;
  const nextTemplate = pickNextTemplate(templates, history);
  const todayWeighIn = weighInSummary?.points.find(
    (p) => p.weigh_date === todayIso
  );

  const todaySteps = activitySummary?.today.steps ?? 0;
  const stepGoal = activitySummary?.daily_step_goal ?? 8000;
  const stepPct = Math.min(
    100,
    Math.round((todaySteps / Math.max(stepGoal, 1)) * 100)
  );
  const stepGoalHit = todaySteps >= stepGoal;
  const visiblePendingReminders = reminderStatus
    ? filterVisiblePendingItems(reminderStatus, reminderSettings)
    : [];

  function focusWeighInInput() {
    const card = document.getElementById("morning-weighin");
    card?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => {
      const input = document.getElementById("morning-weighin-input");
      if (input instanceof HTMLInputElement) {
        input.focus();
      }
    }, 250);
  }

  return (
    <div className="space-y-4 px-4 py-5">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <VantyxMark size={34} />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-[0.2em] text-[#FAFAFA]">
                VANTYX
              </span>
              <span className="rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#FF2E4C]">
                {GOAL_LABELS[profile.goal]}
              </span>
            </div>
            <p className="font-metric text-[11px] tracking-wider text-[#A1A1AA]">
              {formatTodayDate()}
              {profile.full_name ? ` · ${profile.full_name}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Link
            href="/guide"
            aria-label="Open VANTYX Playbook Guide"
            title="VANTYX Playbook"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA]"
          >
            <BookOpen className="h-4 w-4" />
          </Link>
          <Link
            href="/settings"
            aria-label="Smart Reminders and Settings"
            title="Smart Reminders & Settings"
            className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA]"
          >
            <Bell className="h-4 w-4" />
            {visiblePendingReminders.length > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#FF2E4C]"
              />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setIsEditingProfile(true)}
            aria-label="Edit profile and targets"
            title="Edit profile"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA]"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Conditional Smart Reminders Nudge (only shown when items haven't started yet) */}
      {visiblePendingReminders.length > 0 && (
        <section
          aria-label="Pending daily reminders"
          className="rounded-2xl border border-[#FF2E4C]/35 bg-[#121215] p-3.5"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 text-[#FF2E4C]" />
              <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#FAFAFA]">
                Haven&apos;t Started Yet
              </h2>
              <span className="font-metric rounded bg-[#FF2E4C]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FF2E4C]">
                {visiblePendingReminders.length}
              </span>
            </div>
            <Link
              href="/settings"
              className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              Settings
            </Link>
          </div>

          <div className="space-y-1.5">
            {visiblePendingReminders.map((item) => {
              const inner = (
                <>
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF2E4C]"
                    />
                    <span className="truncate text-xs font-medium text-[#FAFAFA]">
                      {item.title}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
                    <span>{item.cta_label}</span>
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </>
              );

              if (item.route === "/") {
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={focusWeighInInput}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-left transition-colors hover:border-[#FF2E4C]/50"
                  >
                    {inner}
                  </button>
                );
              }

              return (
                <Link
                  key={item.key}
                  href={item.route}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 transition-colors hover:border-[#FF2E4C]/50"
                >
                  {inner}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Daily Nutrition Targets Card (Live Synced) */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#A1A1AA]">
              {kcalOver > 0 ? "Calories Over Target" : "Calories Remaining"}
            </p>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className={`font-metric text-4xl font-bold tracking-tight ${
                  kcalOver > 0 ? "text-[#FF2E4C]" : "text-[#FAFAFA]"
                }`}
              >
                {kcalOver > 0
                  ? `+${kcalOver.toLocaleString()}`
                  : remainingKcal.toLocaleString()}
              </span>
              <span className="font-mono text-xs uppercase tracking-wider text-[#A1A1AA]">
                kcal
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-1.5 text-right">
            <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
              Logged
            </p>
            <p className="font-metric text-xs font-semibold text-[#FAFAFA]">
              {loggedKcal.toLocaleString()} kcal
            </p>
          </div>
        </div>

        <div className="my-4 h-px bg-[#222228]" />

        <div className="space-y-3.5">
          <MacroProgressBar
            label="Calories"
            current={loggedKcal}
            target={targetKcal}
            unit=" kcal"
            barColorClass="bg-[#FF2E4C]"
            accentTextClass="text-[#FF2E4C]"
            overage={kcalOver}
          />
          <MacroProgressBar
            label="Protein"
            current={loggedProtein}
            target={targetProtein}
            unit="g"
            barColorClass="bg-[#22C55E]"
            accentTextClass="text-[#22C55E]"
            goalMetBadge={proteinMet}
          />
          <MacroProgressBar
            label="Carbs"
            current={loggedCarbs}
            target={targetCarbs}
            unit="g"
            barColorClass="bg-[#FAFAFA]"
            accentTextClass="text-[#FAFAFA]"
          />
          <MacroProgressBar
            label="Fat"
            current={loggedFat}
            target={targetFat}
            unit="g"
            barColorClass="bg-[#F59E0B]"
            accentTextClass="text-[#F59E0B]"
          />
        </div>

        <Link
          href="/diet"
          className="mt-4 flex w-full items-center justify-between rounded-xl border border-[#222228] bg-[#18181C] px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/60"
        >
          <span className="inline-flex items-center gap-2">
            <Camera className="h-4 w-4 text-[#FF2E4C]" />
            <span>Log Meal / Snap Plate</span>
          </span>
          <ArrowRight className="h-4 w-4 text-[#FF2E4C]" />
        </Link>
      </section>

      {/* Morning Weigh-In Quick Card */}
      <section
        id="morning-weighin"
        className="rounded-2xl border border-[#222228] bg-[#121215] p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#FF2E4C]" />
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
              Morning Weigh-In
            </h2>
          </div>

          <Link
            href="/progress"
            className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <span>Trend</span>
            <ArrowRight className="h-3 w-3 text-[#FF2E4C]" />
          </Link>
        </div>

        {todayWeighIn && !editingWeighIn ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5">
            <div className="flex items-baseline gap-3">
              <span className="font-metric text-lg font-bold text-[#FAFAFA]">
                {todayWeighIn.weight_kg} kg
              </span>
              {weighInSummary?.current_7d_avg_kg != null && (
                <span className="font-metric text-[11px] text-[#A1A1AA]">
                  7d Avg:{" "}
                  <span className="font-semibold text-[#FF2E4C]">
                    {weighInSummary.current_7d_avg_kg} kg
                  </span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setQuickWeight(String(todayWeighIn.weight_kg));
                setEditingWeighIn(true);
              }}
              aria-label="Edit today's weigh-in"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#121215] text-[#A1A1AA] hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleQuickWeighIn} className="mt-3 flex items-center gap-2">
            <input
              id="morning-weighin-input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="20"
              max="350"
              required
              value={quickWeight}
              onChange={(e) => setQuickWeight(e.target.value)}
              placeholder={
                weighInSummary?.latest_weight_kg != null
                  ? `${weighInSummary.latest_weight_kg} kg`
                  : "Enter weight (kg)"
              }
              aria-label="Morning weight in kg"
              className="font-metric min-w-0 flex-1 rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-sm font-bold text-[#FAFAFA] placeholder:text-[#A1A1AA]/45 focus:border-[#FF2E4C] focus:outline-none"
            />
            {editingWeighIn && (
              <button
                type="button"
                onClick={() => setEditingWeighIn(false)}
                className="rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={savingWeighIn}
              className="flex shrink-0 items-center justify-center rounded-xl bg-[#FF2E4C] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] disabled:opacity-60"
            >
              {savingWeighIn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Save"
              )}
            </button>
          </form>
        )}

        {weighInError && (
          <p className="mt-2 text-xs text-[#FF2E4C]" role="alert">
            {weighInError}
          </p>
        )}
      </section>

      {/* Daily Movement & Steps Card */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Footprints className="h-4 w-4 text-[#FF2E4C]" />
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                Daily Movement &amp; Steps
              </h2>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span
                className={`font-metric text-3xl font-bold tracking-tight ${
                  stepGoalHit ? "text-[#22C55E]" : "text-[#FAFAFA]"
                }`}
              >
                {todaySteps.toLocaleString()}
              </span>
              <span className="font-metric text-xs text-[#A1A1AA]">
                / {stepGoal.toLocaleString()}
              </span>
            </div>
          </div>

          {stepGoalHit && (
            <span className="rounded-md bg-[#22C55E]/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#22C55E]">
              GOAL HIT
            </span>
          )}
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#18181C]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              stepGoalHit ? "bg-[#22C55E]" : "bg-[#FF2E4C]"
            }`}
            style={{ width: `${stepPct}%` }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between font-metric text-[11px] text-[#A1A1AA]">
          <span>{(activitySummary?.today.distance_km ?? 0).toFixed(2)} km</span>
          <span>{activitySummary?.today.active_kcal ?? 0} kcal burn</span>
          <span>7d avg: {(activitySummary?.avg_7d_steps ?? 0).toLocaleString()}</span>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <Link
            href="/activity"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FF2E4C] px-3 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48]"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Live Tracker</span>
          </Link>

          <Link
            href="/activity#sync"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
          >
            <span>Auto-Sync / Log</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#FF2E4C]" />
          </Link>
        </div>
      </section>

      {/* Today's Session Card (Live Split / Active Session) */}
      <section className="relative overflow-hidden rounded-2xl border border-[#222228] bg-[#121215] p-5">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1 bg-[#FF2E4C]"
        />
        <div className="pl-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-[#FF2E4C]" />
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Today&apos;s Session
              </h2>
            </div>
            {activeSession ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#FF2E4C]/40 bg-[#FF2E4C]/[0.14] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF2E4C]" />
                IN PROGRESS
              </span>
            ) : (
              <span className="font-metric rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1 text-[11px] font-semibold text-[#FAFAFA]">
                {templates.length > 0
                  ? `${templates.length}-day split`
                  : `${gymDays} days/week`}
              </span>
            )}
          </div>

          {activeSession ? (
            <>
              <p className="mt-2.5 text-sm font-bold text-[#FAFAFA]">
                {activeSession.day_name}
              </p>
              <p className="mt-1 font-metric text-xs text-[#A1A1AA]">
                {activeSession.sets.length} sets logged · session active
              </p>
              <Link
                href="/workout"
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99]"
              >
                <span>RESUME ACTIVE SESSION</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          ) : nextTemplate ? (
            <>
              <p className="mt-2.5 text-sm font-bold text-[#FAFAFA]">
                Next Up: {nextTemplate.day_name} ·{" "}
                <span className="font-metric text-[#FF2E4C]">
                  {nextTemplate.exercises.length} exercises
                </span>
              </p>
              <p className="mt-1 truncate text-xs text-[#A1A1AA]">
                {nextTemplate.exercises
                  .slice(0, 3)
                  .map((e) => e.name)
                  .join(" · ")}
              </p>
              <Link
                href="/workout"
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99]"
              >
                <span>Open Workout Mode</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          ) : (
            <>
              <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                No training split configured yet. Generate a{" "}
                <span className="font-metric text-[#FAFAFA]">
                  {gymDays}-day
                </span>{" "}
                progressive-overload split in Workout Mode to start tracking
                sets and PRs.
              </p>
              <Link
                href="/workout"
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99]"
              >
                <span>Generate Split</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          )}
        </div>
      </section>

      {/* System Status / Staples Sync Card */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#18181C]">
              <Utensils className="h-4 w-4 text-[#22C55E]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-[#22C55E]" />
                <span className="text-xs font-semibold text-[#FAFAFA]">
                  API Connected
                </span>
              </div>
              <p className="font-metric mt-0.5 text-[11px] text-[#A1A1AA]">
                {staplesLoaded
                  ? `${staples.length} Staples Ready`
                  : "Staples sync pending"}
                {dietSummary ? ` · ${dietSummary.meals.length} meals today` : ""}
              </p>
            </div>
          </div>

          <Link
            href="/diet"
            className="flex items-center gap-1 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
          >
            <span>Diet Hub</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#FF2E4C]" />
          </Link>
        </div>
      </section>

      {/* Coach & Weekly Check-In Strip */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14]">
              <Bot className="h-4 w-4 text-[#FF2E4C]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Coach &amp; Weekly Check-In
              </p>
              <p className="font-metric mt-0.5 truncate text-[11px] text-[#A1A1AA]">
                {latestCheckin
                  ? `Week of ${formatShortDate(latestCheckin.week_start_date)} · ${
                      latestCheckin.applied
                        ? "Applied"
                        : latestCheckin.recommended_kcal_delta !== 0
                          ? `${latestCheckin.recommended_kcal_delta > 0 ? "+" : ""}${latestCheckin.recommended_kcal_delta} kcal ready`
                          : "On target"
                    }`
                  : "Run your first Weekly Check-In"}
              </p>
            </div>
          </div>

          <Link
            href="/coach"
            className="flex shrink-0 items-center gap-1 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
          >
            <span>Coach</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#FF2E4C]" />
          </Link>
        </div>
      </section>
    </div>
  );
}
