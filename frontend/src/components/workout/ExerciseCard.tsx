/* eslint-disable @next/next/no-img-element */
"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Dumbbell,
  Flame,
  Loader2,
  PlayCircle,
  Plus,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { findExerciseVisual, getExerciseImageUrl } from "@/lib/exerciseMedia";
import { ExerciseGuideModal } from "@/components/workout/ExerciseGuideModal";
import type {
  ExerciseTemplate,
  PreviousSetSummary,
  ProgressionTarget,
  WorkoutSet,
} from "@/lib/types";

interface ExerciseCardProps {
  exercise: ExerciseTemplate;
  displayName: string;
  previousSets: PreviousSetSummary[];
  target: ProgressionTarget | null;
  currentPr1rm: number | null;
  loggedSets: WorkoutSet[];
  onRename: (newName: string) => void;
  onLogSet: (payload: {
    exercise_name: string;
    set_number: number;
    weight_kg: number;
    reps: number;
    rpe: number | null;
    rest_sec: number;
  }) => Promise<void>;
  onDeleteSet: (setId: string) => Promise<void>;
}

interface DraftRow {
  weight: string;
  reps: string;
  rpe: string;
}

export function ExerciseCard({
  exercise,
  displayName,
  previousSets,
  target,
  currentPr1rm,
  loggedSets,
  onRename,
  onLogSet,
  onDeleteSet,
}: ExerciseCardProps) {
  const [extraRows, setExtraRows] = useState(0);
  const [drafts, setDrafts] = useState<Record<number, DraftRow>>({});
  const [loggingSetNumber, setLoggingSetNumber] = useState<number | null>(null);
  const [deletingSetId, setDeletingSetId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const [isSwapping, setIsSwapping] = useState(false);
  const [swapInput, setSwapInput] = useState(displayName);
  const [guideOpen, setGuideOpen] = useState(false);
  const [failedThumbUrl, setFailedThumbUrl] = useState<string | null>(null);

  const matchedVisual = useMemo(
    () => findExerciseVisual(displayName),
    [displayName]
  );
  const thumbUrl =
    matchedVisual && matchedVisual.images.length > 0
      ? getExerciseImageUrl(matchedVisual.images[0])
      : null;

  const loggedByNumber = new Map<number, WorkoutSet>();
  for (const s of loggedSets) {
    loggedByNumber.set(s.set_number, s);
  }

  const maxLoggedSetNumber =
    loggedSets.length > 0
      ? Math.max(...loggedSets.map((s) => s.set_number))
      : 0;
  const totalRows = Math.max(
    exercise.target_sets + extraRows,
    maxLoggedSetNumber
  );

  // Best e1RM across historical PR and any set logged in this session
  const sessionBestPr = loggedSets.reduce<number | null>((acc, s) => {
    if (s.est_1rm == null) return acc;
    if (acc == null || s.est_1rm > acc) return s.est_1rm;
    return acc;
  }, currentPr1rm);

  const lastTopSet =
    previousSets.length > 0
      ? previousSets.reduce((best, s) =>
          s.weight_kg > best.weight_kg ||
          (s.weight_kg === best.weight_kg && s.reps > best.reps)
            ? s
            : best
        )
      : null;

  function getDefaultDraft(setNumber: number): DraftRow {
    const existing = drafts[setNumber];
    if (existing) return existing;

    // Prefer the most recent logged set in this session for fast repeat logging
    const prevLogged = loggedSets
      .filter((s) => s.set_number < setNumber)
      .sort((a, b) => b.set_number - a.set_number)[0];

    if (prevLogged) {
      return {
        weight: String(prevLogged.weight_kg),
        reps: String(prevLogged.reps),
        rpe: "",
      };
    }

    return {
      weight:
        target?.target_weight_kg != null ? String(target.target_weight_kg) : "",
      reps: String(target?.target_reps ?? exercise.min_reps),
      rpe: "",
    };
  }

  function updateDraft(setNumber: number, field: keyof DraftRow, value: string) {
    const current = getDefaultDraft(setNumber);
    setDrafts((prev) => ({
      ...prev,
      [setNumber]: {
        ...current,
        [field]: value,
      },
    }));
  }

  async function handleLogRow(setNumber: number) {
    setRowError(null);
    const draft = getDefaultDraft(setNumber);
    const weight = Number(draft.weight);
    const reps = Number(draft.reps);
    const rpeRaw = draft.rpe.trim();
    const rpe = rpeRaw ? Number(rpeRaw) : null;

    if (draft.weight.trim() === "" || !Number.isFinite(weight) || weight < 0) {
      setRowError(`Set ${setNumber}: Enter a valid weight (kg).`);
      return;
    }
    if (!Number.isInteger(reps) || reps < 1 || reps > 200) {
      setRowError(`Set ${setNumber}: Enter valid reps (1–200).`);
      return;
    }
    if (rpe !== null && (!Number.isFinite(rpe) || rpe < 1 || rpe > 10)) {
      setRowError(`Set ${setNumber}: RPE must be between 1.0 and 10.0.`);
      return;
    }

    setLoggingSetNumber(setNumber);
    try {
      await onLogSet({
        exercise_name: displayName,
        set_number: setNumber,
        weight_kg: weight,
        reps,
        rpe,
        rest_sec: exercise.rest_sec || 90,
      });
    } catch (err) {
      setRowError(
        err instanceof Error ? err.message : "Failed to save set."
      );
    } finally {
      setLoggingSetNumber(null);
    }
  }

  async function handleDeleteRow(setId: string) {
    setRowError(null);
    setDeletingSetId(setId);
    try {
      await onDeleteSet(setId);
    } catch (err) {
      setRowError(
        err instanceof Error ? err.message : "Failed to delete set."
      );
    } finally {
      setDeletingSetId(null);
    }
  }

  function commitSwap() {
    const trimmed = swapInput.trim();
    if (trimmed) {
      if (trimmed !== displayName) {
        setDrafts({});
        setRowError(null);
      }
      onRename(trimmed);
    } else {
      setSwapInput(displayName);
    }
    setIsSwapping(false);
  }

  const bannerTone =
    target?.status === "increase_weight"
      ? "border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.12] text-[#FAFAFA]"
      : target?.status === "increase_reps"
        ? "border-[#22C55E]/35 bg-[#22C55E]/[0.10] text-[#FAFAFA]"
        : "border-[#222228] bg-[#18181C] text-[#A1A1AA]";

  const targetAccent =
    target?.status === "increase_weight"
      ? "text-[#FF2E4C]"
      : target?.status === "increase_reps"
        ? "text-[#22C55E]"
        : "text-[#F59E0B]";

  return (
    <article className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2.5">
        {thumbUrl && (
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            aria-label={`View form demo for ${displayName}`}
            title="View form demo"
            className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#222228] bg-[#09090B] transition-colors hover:border-[#FF2E4C]/60"
          >
            {failedThumbUrl !== thumbUrl ? (
              <img
                src={thumbUrl}
                alt={displayName}
                loading="lazy"
                onError={() => setFailedThumbUrl(thumbUrl)}
                className="h-full w-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#A1A1AA]">
                <Dumbbell className="h-4 w-4" />
              </div>
            )}
          </button>
        )}

        <div className="min-w-0 flex-1">
          {isSwapping ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={swapInput}
                onChange={(e) => setSwapInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitSwap();
                  } else if (e.key === "Escape") {
                    setSwapInput(displayName);
                    setIsSwapping(false);
                  }
                }}
                autoFocus
                className="w-full rounded-lg border border-[#FF2E4C] bg-[#18181C] px-2.5 py-1.5 text-xs font-semibold text-[#FAFAFA] focus:outline-none"
              />
              <button
                type="button"
                onClick={commitSwap}
                aria-label="Confirm swap exercise"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FF2E4C] text-[#FAFAFA]"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwapInput(displayName);
                  setIsSwapping(false);
                }}
                aria-label="Cancel swap exercise"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <h3 className="text-sm font-bold leading-snug text-[#FAFAFA]">
              {displayName}
            </h3>
          )}

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded-md border border-[#222228] bg-[#18181C] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#A1A1AA]">
              {exercise.muscle_group}
            </span>
            <span className="font-metric rounded-md border border-[#222228] bg-[#18181C] px-2 py-0.5 text-[10px] text-[#A1A1AA]">
              {exercise.target_sets} × {exercise.min_reps}–{exercise.max_reps} ·{" "}
              {exercise.rest_sec}s
            </span>
            {sessionBestPr != null && sessionBestPr > 0 && (
              <span className="font-metric inline-flex items-center gap-1 rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.12] px-2 py-0.5 text-[10px] font-semibold text-[#FF2E4C]">
                <Trophy className="h-2.5 w-2.5" />
                PR {sessionBestPr}kg e1RM
              </span>
            )}
          </div>
        </div>

        {!isSwapping && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              title="View form cues and demo"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#222228] bg-[#18181C] px-2 text-[11px] font-medium text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C]"
            >
              <PlayCircle className="h-3.5 w-3.5 text-[#FF2E4C]" />
              <span>Form / Demo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSwapInput(displayName);
                setIsSwapping(true);
              }}
              title="Swap exercise for this session"
              aria-label={`Swap ${displayName}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Double-Progression Target Banner */}
      {target && (
        <div className={`mt-3 rounded-xl border px-3 py-2.5 ${bannerTone}`}>
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span
              className={`font-metric text-xs font-bold uppercase tracking-wider ${targetAccent}`}
            >
              {target.target_weight_kg != null
                ? `TARGET: ${target.target_weight_kg}kg × ${target.target_reps}`
                : `TARGET: CALIBRATE · ${target.target_reps} REPS`}
            </span>
            {lastTopSet && (
              <span className="font-metric text-[10px] text-[#A1A1AA]">
                Last top: {lastTopSet.weight_kg}kg × {lastTopSet.reps}
                {lastTopSet.rpe != null ? ` @${lastTopSet.rpe}` : ""}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#A1A1AA]">
            {target.guidance}
          </p>
        </div>
      )}

      {/* Set Table Header */}
      <div className="mt-3.5 grid grid-cols-[32px_1fr_1fr_54px_44px] items-center gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
        <span className="text-center">Set</span>
        <span>KG</span>
        <span>Reps</span>
        <span>RPE</span>
        <span className="text-center">Log</span>
      </div>

      {/* Set Rows */}
      <div className="mt-1.5 space-y-2">
        {Array.from({ length: totalRows }, (_, i) => i + 1).map((setNum) => {
          const logged = loggedByNumber.get(setNum);
          if (logged) {
            const isDeleting = deletingSetId === logged.id;
            return (
              <div
                key={`logged-${logged.id}`}
                className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/[0.07] px-2 py-2"
              >
                <div className="grid grid-cols-[32px_1fr_1fr_54px_44px] items-center gap-2">
                  <span className="font-metric text-center text-xs font-bold text-[#22C55E]">
                    {logged.set_number}
                  </span>
                  <span className="font-metric text-sm font-bold text-[#FAFAFA]">
                    {logged.weight_kg}
                    <span className="ml-0.5 text-[10px] font-normal text-[#A1A1AA]">
                      kg
                    </span>
                  </span>
                  <span className="font-metric text-sm font-bold text-[#FAFAFA]">
                    {logged.reps}
                  </span>
                  <span className="font-metric text-xs text-[#A1A1AA]">
                    {logged.rpe != null ? logged.rpe : "—"}
                  </span>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => handleDeleteRow(logged.id)}
                    aria-label={`Delete set ${logged.set_number}`}
                    className="flex h-9 w-9 items-center justify-center justify-self-center rounded-lg border border-[#222228] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-50"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <div className="mt-1.5 flex items-center justify-between pl-9 pr-1">
                  <span className="font-metric text-[10px] text-[#A1A1AA]">
                    {logged.est_1rm != null
                      ? `e1RM ${logged.est_1rm}kg`
                      : "Logged"}
                  </span>
                  {logged.is_pr && (
                    <span className="font-metric inline-flex items-center gap-1 rounded-md bg-[#FF2E4C] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FAFAFA]">
                      <Flame className="h-2.5 w-2.5" />
                      NEW PR
                    </span>
                  )}
                </div>
              </div>
            );
          }

          const draft = getDefaultDraft(setNum);
          const isLogging = loggingSetNumber === setNum;

          return (
            <div
              key={`draft-${setNum}`}
              className="grid grid-cols-[32px_1fr_1fr_54px_44px] items-center gap-2 rounded-xl border border-[#222228] bg-[#18181C] px-2 py-1.5"
            >
              <span className="font-metric text-center text-xs font-semibold text-[#A1A1AA]">
                {setNum}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0"
                value={draft.weight}
                onChange={(e) => updateDraft(setNum, "weight", e.target.value)}
                placeholder="kg"
                aria-label={`${displayName} set ${setNum} weight kg`}
                className="font-metric w-full rounded-lg border border-[#222228] bg-[#121215] px-2 py-2 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none"
              />
              <input
                type="number"
                inputMode="numeric"
                min="1"
                value={draft.reps}
                onChange={(e) => updateDraft(setNum, "reps", e.target.value)}
                placeholder="reps"
                aria-label={`${displayName} set ${setNum} reps`}
                className="font-metric w-full rounded-lg border border-[#222228] bg-[#121215] px-2 py-2 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none"
              />
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min="1"
                max="10"
                value={draft.rpe}
                onChange={(e) => updateDraft(setNum, "rpe", e.target.value)}
                placeholder="—"
                aria-label={`${displayName} set ${setNum} RPE`}
                className="font-metric w-full rounded-lg border border-[#222228] bg-[#121215] px-1.5 py-2 text-center text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none"
              />
              <button
                type="button"
                disabled={isLogging}
                onClick={() => handleLogRow(setNum)}
                aria-label={`Log set ${setNum}`}
                className="flex h-10 w-10 items-center justify-center justify-self-center rounded-xl bg-[#FF2E4C] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-95 disabled:opacity-60"
              >
                {isLogging ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-5 w-5" strokeWidth={2.75} />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {rowError && (
        <p className="mt-2 text-xs text-[#FF2E4C]" role="alert">
          {rowError}
        </p>
      )}

      <button
        type="button"
        onClick={() => setExtraRows((n) => n + 1)}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#222228] bg-[#18181C]/60 py-2 text-xs font-medium text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA]"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>Add Set</span>
      </button>

      <ExerciseGuideModal
        exerciseName={displayName}
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </article>
  );
}
