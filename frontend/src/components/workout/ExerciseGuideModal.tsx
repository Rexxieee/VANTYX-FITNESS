"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useState } from "react";
import {
  Dumbbell,
  ExternalLink,
  Pause,
  Play,
  Video,
  X,
} from "lucide-react";
import {
  findExerciseVisual,
  getExerciseImageUrl,
  getYouTubeFormSearchUrl,
} from "@/lib/exerciseMedia";

interface ExerciseGuideModalProps {
  exerciseName: string;
  open: boolean;
  onClose: () => void;
}

export function ExerciseGuideModal({
  exerciseName,
  open,
  onClose,
}: ExerciseGuideModalProps) {
  const [frameIndex, setFrameIndex] = useState<0 | 1>(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [imageFailed, setImageFailed] = useState(false);

  const match = useMemo(
    () => (open ? findExerciseVisual(exerciseName) : null),
    [exerciseName, open]
  );

  const hasTwoFrames = Boolean(match && match.images && match.images.length >= 2);
  const hasAnyFrame = Boolean(match && match.images && match.images.length >= 1);

  // Reset viewer state when modal opens or exercise changes
  useEffect(() => {
    if (!open) return;
    setFrameIndex(0);
    setIsPlaying(true);
    setImageFailed(false);
  }, [open, exerciseName]);

  // Auto-toggle between Start (0) and Finish (1) frames every 1200ms
  useEffect(() => {
    if (!open || !isPlaying || !hasTwoFrames) return;
    const interval = setInterval(() => {
      setFrameIndex((prev) => (prev === 0 ? 1 : 0));
    }, 1200);
    return () => clearInterval(interval);
  }, [open, isPlaying, hasTwoFrames]);

  if (!open) return null;

  const activeImagePath =
    match && match.images.length > 0
      ? match.images[frameIndex] ?? match.images[0]
      : null;

  const youtubeUrl = getYouTubeFormSearchUrl(exerciseName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-guide-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#222228] bg-[#121215] p-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#FF2E4C]">
              Form &amp; Execution Guide
            </p>
            <h2
              id="exercise-guide-title"
              className="mt-1 text-base font-bold leading-snug text-[#FAFAFA]"
            >
              {exerciseName}
            </h2>
            {match &&
              match.name.toLowerCase() !== exerciseName.trim().toLowerCase() && (
                <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                  Matched demo: {match.name}
                </p>
              )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close exercise guide"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Muscle & Equipment Badges */}
        {match && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {match.primaryMuscles.map((muscle) => (
              <span
                key={`pm-${muscle}`}
                className="rounded-md border border-[#FF2E4C]/40 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]"
              >
                {muscle}
              </span>
            ))}
            {match.secondaryMuscles.map((muscle) => (
              <span
                key={`sm-${muscle}`}
                className="rounded-md border border-[#222228] bg-[#18181C] px-2 py-0.5 text-[10px] font-medium capitalize text-[#A1A1AA]"
              >
                {muscle}
              </span>
            ))}
            {match.equipment && (
              <span className="rounded-md border border-[#222228] bg-[#09090B] px-2 py-0.5 font-mono text-[10px] capitalize text-[#FAFAFA]/80">
                {match.equipment}
              </span>
            )}
          </div>
        )}

        {/* Animated 2-Frame Demo Viewer OR Custom Lift Notice */}
        {match && hasAnyFrame && !imageFailed && activeImagePath ? (
          <div className="mt-4 overflow-hidden rounded-xl border border-[#222228] bg-[#09090B]">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#18181C]">
              <img
                src={getExerciseImageUrl(activeImagePath)}
                alt={`${exerciseName} ${frameIndex === 0 ? "start" : "finish"} position`}
                loading="lazy"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-contain"
              />

              <span className="absolute left-2.5 top-2.5 rounded-md border border-[#222228] bg-[#09090B]/85 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FAFAFA] backdrop-blur-sm">
                {frameIndex === 0 ? "START POSITION" : "FINISH POSITION"}
              </span>

              {hasTwoFrames && (
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? "Pause demo animation" : "Play demo animation"}
                  className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-md border border-[#222228] bg-[#09090B]/85 px-2 py-1 font-mono text-[10px] font-semibold text-[#FAFAFA] backdrop-blur-sm hover:border-[#FF2E4C]/60"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3 w-3 text-[#FF2E4C]" />
                      <span>PAUSE</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 text-[#22C55E]" />
                      <span>PLAY</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {hasTwoFrames && (
              <div className="grid grid-cols-2 gap-1.5 border-t border-[#222228] bg-[#121215] p-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setFrameIndex(0);
                  }}
                  className={`rounded-lg py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    frameIndex === 0
                      ? "bg-[#FF2E4C] text-[#FAFAFA]"
                      : "bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  START
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setFrameIndex(1);
                  }}
                  className={`rounded-lg py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    frameIndex === 1
                      ? "bg-[#FF2E4C] text-[#FAFAFA]"
                      : "bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  FINISH
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-[#222228] bg-[#18181C] p-5 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
              <Dumbbell className="h-5 w-5 text-[#FF2E4C]" />
            </div>
            <p className="mt-3 text-xs font-semibold text-[#FAFAFA]">
              {match
                ? "Demo preview unavailable offline"
                : "Custom or Specialty Lift"}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">
              {match
                ? "Follow the execution cues below or launch a quick form video on YouTube."
                : "No built-in photo sequence matched this exact variation. Watch a quick form breakdown on YouTube below."}
            </p>
          </div>
        )}

        {/* Step-by-Step Execution List */}
        {match && match.instructions.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
              Step-By-Step Execution
            </h3>
            <ol className="space-y-2">
              {match.instructions.map((step, idx) => (
                <li
                  key={`${match.id}-step-${idx}`}
                  className="flex items-start gap-2.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs leading-relaxed text-[#FAFAFA]/90"
                >
                  <span className="font-metric mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FF2E4C]/[0.14] text-[10px] font-bold text-[#FF2E4C]">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Always-present YouTube Form Video CTA */}
        <a
          href={youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/[0.14] px-4 py-3 text-xs font-bold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#FF2E4C] hover:text-[#FAFAFA]"
        >
          <Video className="h-4 w-4 text-[#FF2E4C]" />
          <span>Watch Form Video on YouTube</span>
          <ExternalLink className="h-3.5 w-3.5 opacity-80" />
        </a>
      </div>
    </div>
  );
}
