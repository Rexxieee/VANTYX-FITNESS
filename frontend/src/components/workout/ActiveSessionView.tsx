"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flag,
  Flame,
  Loader2,
  RefreshCw,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import {
  ApiError,
  completeWorkoutSession,
  deleteWorkoutSet,
  discardWorkoutSession,
  getTemplateTargets,
  logWorkoutSet,
} from "@/lib/api";
import type {
  ActiveWorkoutSession,
  ExerciseTarget,
  SessionSummary,
  WorkoutSet,
} from "@/lib/types";
import { formatDurationClock } from "@/lib/workoutUtils";
import { ExerciseCard } from "@/components/workout/ExerciseCard";
import { RestTimerBar } from "@/components/workout/RestTimerBar";

interface ActiveSessionViewProps {
  session: ActiveWorkoutSession;
  onCompleted: (summary: SessionSummary) => void;
  onDiscarded: () => void;
}

function swapsStorageKey(sessionId: string): string {
  return `vantyx_session_swaps_v1:${sessionId}`;
}

function loadSavedSwaps(sessionId: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(swapsStorageKey(sessionId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return {};
}

function clearSavedSwaps(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(swapsStorageKey(sessionId));
  } catch {
    // Ignore storage errors
  }
}

interface ActiveCardItem {
  key: string;
  originalName: string;
  targetEntry: ExerciseTarget;
}

export function ActiveSessionView({
  session,
  onCompleted,
  onDiscarded,
}: ActiveSessionViewProps) {
  const [sets, setSets] = useState<WorkoutSet[]>(session.sets);
  const [targets, setTargets] = useState<ExerciseTarget[]>([]);
  const [loadingTargets, setLoadingTargets] = useState<boolean>(
    Boolean(session.template_id)
  );
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [swappedNames, setSwappedNames] = useState<Record<string, string>>(() =>
    loadSavedSwaps(session.id)
  );

  // Live elapsed workout clock anchored to session.created_at
  const [elapsedSec, setElapsedSec] = useState<number>(() => {
    const startedAt = new Date(session.created_at).getTime();
    if (Number.isNaN(startedAt)) return 0;
    return Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  });

  // Wall-clock anchored automatic rest timer (accurate across screen locks / backgrounding)
  const [restEndsAtMs, setRestEndsAtMs] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState<number>(0);
  const [restExercise, setRestExercise] = useState<string | null>(null);
  const [restNowMs, setRestNowMs] = useState<number>(() => Date.now());

  // Finish & Discard modal state
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [durationOverride, setDurationOverride] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [completing, setCompleting] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (Object.keys(swappedNames).length > 0) {
        window.localStorage.setItem(
          swapsStorageKey(session.id),
          JSON.stringify(swappedNames)
        );
      } else {
        window.localStorage.removeItem(swapsStorageKey(session.id));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [session.id, swappedNames]);

  useEffect(() => {
    const startedAt = new Date(session.created_at).getTime();
    const interval = setInterval(() => {
      if (!Number.isNaN(startedAt)) {
        setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
      } else {
        setElapsedSec((s) => s + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [session.created_at]);

  useEffect(() => {
    if (restEndsAtMs === null || restTotal <= 0) return;
    setRestNowMs(Date.now());
    const interval = setInterval(() => {
      const now = Date.now();
      setRestNowMs(now);
      if (now >= restEndsAtMs) {
        clearInterval(interval);
      }
    }, 250);
    return () => clearInterval(interval);
  }, [restEndsAtMs, restTotal]);

  const restRemaining =
    restEndsAtMs !== null && restTotal > 0
      ? Math.max(0, Math.ceil((restEndsAtMs - restNowMs) / 1000))
      : 0;

  const loadTargets = useCallback(async () => {
    if (!session.template_id) {
      setLoadingTargets(false);
      setTargetsError(null);
      return;
    }
    setLoadingTargets(true);
    setTargetsError(null);
    try {
      const data = await getTemplateTargets(session.template_id);
      setTargets(data);
    } catch (err) {
      setTargetsError(
        err instanceof ApiError
          ? err.detail
          : "Could not load template exercises and targets."
      );
    } finally {
      setLoadingTargets(false);
    }
  }, [session.template_id]);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  // Combine template exercises with any custom/swapped exercises logged in this session
  const cardItems = useMemo<ActiveCardItem[]>(() => {
    const items: ActiveCardItem[] = targets.map((entry, idx) => ({
      key: `${idx}-${entry.exercise.name}`,
      originalName: entry.exercise.name,
      targetEntry: entry,
    }));

    const knownNames = new Set<string>(
      items.map((item) => swappedNames[item.key] ?? item.originalName)
    );

    const extraNames: string[] = [];
    for (const s of sets) {
      if (!knownNames.has(s.exercise_name)) {
        knownNames.add(s.exercise_name);
        extraNames.push(s.exercise_name);
      }
    }

    for (const extraName of extraNames) {
      items.push({
        key: `extra-${extraName}`,
        originalName: extraName,
        targetEntry: {
          exercise: {
            name: extraName,
            muscle_group: "Custom",
            target_sets: 3,
            min_reps: 8,
            max_reps: 12,
            rest_sec: 90,
            is_lower_body: false,
          },
          previous_sets: [],
          target: {
            status: "calibrate",
            target_weight_kg: null,
            target_reps: 8,
            guidance: "Custom or swapped movement for this session.",
          },
          current_pr_1rm: null,
        },
      });
    }

    return items;
  }, [targets, sets, swappedNames]);

  const liveVolumeKg = useMemo(
    () =>
      Math.round(
        sets.reduce((acc, s) => acc + s.weight_kg * s.reps, 0) * 100
      ) / 100,
    [sets]
  );

  const livePrCount = useMemo(
    () => sets.filter((s) => s.is_pr).length,
    [sets]
  );

  async function handleLogSet(payload: {
    exercise_name: string;
    set_number: number;
    weight_kg: number;
    reps: number;
    rpe: number | null;
    rest_sec: number;
  }) {
    const saved = await logWorkoutSet(session.id, {
      exercise_name: payload.exercise_name,
      set_number: payload.set_number,
      weight_kg: payload.weight_kg,
      reps: payload.reps,
      rpe: payload.rpe,
    });
    setSets((prev) => [...prev, saved]);

    const restSeconds = payload.rest_sec > 0 ? payload.rest_sec : 90;
    const now = Date.now();
    setRestNowMs(now);
    setRestTotal(restSeconds);
    setRestEndsAtMs(now + restSeconds * 1000);
    setRestExercise(payload.exercise_name);
  }

  async function handleDeleteSet(setId: string) {
    await deleteWorkoutSet(setId);
    setSets((prev) => prev.filter((s) => s.id !== setId));
  }

  function handleAdjustRest(deltaSec: number) {
    if (restEndsAtMs === null || restTotal <= 0) return;
    const now = Date.now();
    const currentRemaining = Math.max(0, Math.ceil((restEndsAtMs - now) / 1000));
    const nextRemaining = Math.max(0, currentRemaining + deltaSec);
    setRestNowMs(now);
    setRestEndsAtMs(now + nextRemaining * 1000);
    if (nextRemaining > restTotal) {
      setRestTotal(nextRemaining);
    }
  }

  function handleSkipRest() {
    setRestTotal(0);
    setRestEndsAtMs(null);
    setRestExercise(null);
  }

  function openFinishModal() {
    const rawMin = Math.max(1, Math.round(elapsedSec / 60));
    setDurationOverride(String(Math.min(600, rawMin)));
    setConfirmDiscard(false);
    setCompleteError(null);
    setShowFinishModal(true);
  }

  async function handleConfirmFinish() {
    setCompleteError(null);
    const parsedDuration = Math.round(Number(durationOverride));
    const clampedDuration = Number.isFinite(parsedDuration)
      ? Math.max(1, Math.min(1440, parsedDuration))
      : Math.max(1, Math.min(600, Math.round(elapsedSec / 60)));

    setCompleting(true);
    try {
      const summary = await completeWorkoutSession(session.id, {
        duration_min: clampedDuration,
        notes: notes.trim() || null,
      });
      clearSavedSwaps(session.id);
      onCompleted(summary);
    } catch (err) {
      if (err instanceof ApiError) {
        setCompleteError(err.detail);
      } else {
        setCompleteError("Failed to finish session. Please try again.");
      }
      setCompleting(false);
    }
  }

  async function handleConfirmDiscard() {
    setCompleteError(null);
    setDiscarding(true);
    try {
      await discardWorkoutSession(session.id);
      clearSavedSwaps(session.id);
      onDiscarded();
    } catch (err) {
      if (err instanceof ApiError) {
        setCompleteError(err.detail);
      } else {
        setCompleteError("Failed to discard session. Please try again.");
      }
      setDiscarding(false);
    }
  }

  return (
    <div className="pb-6">
      {/* Sticky Top Session Header */}
      <header className="sticky top-0 z-30 border-b border-[#222228] bg-[#09090B]/95 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#FF2E4C]" />
              <h1 className="truncate text-sm font-bold tracking-tight text-[#FAFAFA]">
                {session.day_name}
              </h1>
            </div>
            <div className="mt-0.5 flex items-center gap-2.5 text-[11px] text-[#A1A1AA]">
              <span className="font-metric inline-flex items-center gap-1 text-[#FAFAFA]">
                <Clock className="h-3 w-3 text-[#FF2E4C]" />
                {formatDurationClock(elapsedSec)}
              </span>
              <span className="font-metric">{sets.length} sets</span>
              <span className="font-metric">
                {liveVolumeKg.toLocaleString()} kg
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={openFinishModal}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FF2E4C] px-3.5 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-95"
          >
            <Flag className="h-3.5 w-3.5" />
            <span>FINISH</span>
          </button>
        </div>
      </header>

      {/* Automatic Sticky Rest Timer */}
      <RestTimerBar
        remainingSec={restRemaining}
        totalSec={restTotal}
        exerciseName={restExercise}
        onAdjust={handleAdjustRest}
        onSkip={handleSkipRest}
      />

      {/* Exercise Cards */}
      <div className="mt-4 space-y-4 px-4">
        {targetsError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#FF2E4C]/40 bg-[#121215] p-4 text-xs text-[#FAFAFA]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
              <span>{targetsError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadTargets()}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1.5 text-[11px] font-semibold text-[#FAFAFA]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {loadingTargets ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#222228] bg-[#121215] py-12">
            <Loader2 className="h-5 w-5 animate-spin text-[#FF2E4C]" />
            <p className="mt-3 font-mono text-xs uppercase tracking-[0.18em] text-[#A1A1AA]">
              Computing Targets
            </p>
          </div>
        ) : cardItems.length === 0 ? (
          <div className="rounded-2xl border border-[#222228] bg-[#121215] p-5 text-center">
            <Dumbbell className="mx-auto h-6 w-6 text-[#A1A1AA]" />
            <p className="mt-2 text-xs text-[#A1A1AA]">
              No exercises loaded for this session.
            </p>
            <div className="mt-3 flex items-center justify-center gap-2">
              {session.template_id && (
                <button
                  type="button"
                  onClick={() => void loadTargets()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs font-semibold text-[#FAFAFA] hover:border-[#FF2E4C]/50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reload Exercises</span>
                </button>
              )}
              <button
                type="button"
                onClick={openFinishModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs font-semibold text-[#FF2E4C]"
              >
                <span>Finish / Discard</span>
              </button>
            </div>
          </div>
        ) : (
          cardItems.map((item) => {
            const displayName = swappedNames[item.key] ?? item.originalName;
            const isSwapped =
              displayName.trim().toLowerCase() !==
              item.originalName.trim().toLowerCase();
            const exerciseSets = sets.filter(
              (s) => s.exercise_name === displayName
            );
            const resolvedTarget = isSwapped
              ? {
                  status: "calibrate" as const,
                  target_weight_kg: null,
                  target_reps: item.targetEntry.exercise.min_reps,
                  guidance:
                    "Swapped movement for this session — calibrate your working load.",
                }
              : item.targetEntry.target;

            return (
              <ExerciseCard
                key={item.key}
                exercise={item.targetEntry.exercise}
                displayName={displayName}
                previousSets={isSwapped ? [] : item.targetEntry.previous_sets}
                target={resolvedTarget}
                currentPr1rm={isSwapped ? null : item.targetEntry.current_pr_1rm}
                loggedSets={exerciseSets}
                onRename={(newName) =>
                  setSwappedNames((prev) => ({
                    ...prev,
                    [item.key]: newName,
                  }))
                }
                onLogSet={handleLogSet}
                onDeleteSet={handleDeleteSet}
              />
            );
          })
        )}
      </div>

      {/* Finish Workout Modal */}
      {showFinishModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="finish-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#222228] bg-[#121215] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#FF2E4C]" />
                <h2
                  id="finish-modal-title"
                  className="text-base font-bold text-[#FAFAFA]"
                >
                  Finish Session?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                aria-label="Close finish modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3 text-center">
                <label
                  htmlFor="session_duration_min"
                  className="block text-[10px] uppercase tracking-wider text-[#A1A1AA]"
                >
                  Duration (m)
                </label>
                <input
                  id="session_duration_min"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="1440"
                  value={durationOverride}
                  onChange={(e) => setDurationOverride(e.target.value)}
                  className="font-metric mt-1 w-full rounded-lg border border-[#222228] bg-[#121215] px-1.5 py-1 text-center text-sm font-bold text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                />
              </div>
              <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3 text-center">
                <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                  Volume
                </p>
                <p className="font-metric mt-1 text-sm font-bold text-[#FAFAFA]">
                  {liveVolumeKg.toLocaleString()}kg
                </p>
              </div>
              <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3 text-center">
                <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                  PRs Hit
                </p>
                <p className="font-metric mt-1 inline-flex items-center justify-center gap-1 text-sm font-bold text-[#FF2E4C]">
                  {livePrCount > 0 && <Flame className="h-3.5 w-3.5" />}
                  {livePrCount}
                </p>
              </div>
            </div>

            {Math.round(elapsedSec / 60) > 600 && (
              <p className="mt-2.5 text-[11px] text-[#F59E0B]">
                Session clock ran past 10 hours — duration was capped automatically. Adjust minutes above if needed.
              </p>
            )}

            <div className="mt-4">
              <label
                htmlFor="session_notes"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Session Notes (Optional)
              </label>
              <textarea
                id="session_notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Energy, pump, joint feel, or adjustments for next week..."
                className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/45 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
              />
            </div>

            {completeError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs text-[#FAFAFA]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
                <span>{completeError}</span>
              </div>
            )}

            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                disabled={completing || discarding}
                onClick={() => setShowFinishModal(false)}
                className="flex-1 rounded-xl border border-[#222228] bg-[#18181C] py-3 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-60"
              >
                Keep Lifting
              </button>
              <button
                type="button"
                disabled={completing || discarding}
                onClick={handleConfirmFinish}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-3 text-xs font-bold uppercase tracking-wider text-[#FAFAFA] hover:bg-[#E11D48] disabled:opacity-60"
              >
                {completing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Trophy className="h-4 w-4" />
                    <span>Complete</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 border-t border-[#222228] pt-3">
              {confirmDiscard ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#A1A1AA]">
                    Delete this active session and its sets?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={discarding}
                      onClick={() => setConfirmDiscard(false)}
                      className="rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1.5 text-[11px] font-semibold text-[#A1A1AA]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={discarding}
                      onClick={handleConfirmDiscard}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#FF2E4C] px-2.5 py-1.5 text-[11px] font-bold text-[#FAFAFA] disabled:opacity-60"
                    >
                      {discarding ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      <span>Confirm Discard</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={completing || discarding}
                  onClick={() => setConfirmDiscard(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C]/60 py-2 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Discard Session</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
