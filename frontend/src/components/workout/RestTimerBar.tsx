"use client";

import { useEffect, useRef } from "react";
import { Timer, X } from "lucide-react";
import { formatDurationClock } from "@/lib/workoutUtils";

interface RestTimerBarProps {
  remainingSec: number;
  totalSec: number;
  exerciseName: string | null;
  onAdjust: (deltaSec: number) => void;
  onSkip: () => void;
}

function playRestChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + startOffset + duration
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playTone(880, 0, 0.18);
    playTone(1174.66, 0.2, 0.25);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function RestTimerBar({
  remainingSec,
  totalSec,
  exerciseName,
  onAdjust,
  onSkip,
}: RestTimerBarProps) {
  const prevRemainingRef = useRef<number>(remainingSec);

  useEffect(() => {
    if (totalSec > 0 && prevRemainingRef.current > 0 && remainingSec === 0) {
      playRestChime();
    }
    prevRemainingRef.current = totalSec > 0 ? remainingSec : 0;
  }, [remainingSec, totalSec]);

  if (totalSec <= 0) return null;

  const isDone = remainingSec <= 0;
  const pct = isDone
    ? 100
    : Math.max(0, Math.min(100, Math.round((remainingSec / totalSec) * 100)));

  return (
    <div className="sticky top-[68px] z-20 mx-4 mt-3 overflow-hidden rounded-xl border border-[#222228] bg-[#18181C]/95 shadow-lg backdrop-blur-md">
      <div className="h-1 w-full bg-[#222228]">
        <div
          className={`h-full transition-all duration-300 ${
            isDone ? "bg-[#22C55E]" : "bg-[#FF2E4C]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Timer
            className={`h-4 w-4 shrink-0 ${
              isDone ? "text-[#22C55E]" : "text-[#FF2E4C]"
            }`}
          />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span
                className={`font-metric text-base font-bold ${
                  isDone ? "text-[#22C55E]" : "text-[#FAFAFA]"
                }`}
              >
                {isDone ? "GO!" : formatDurationClock(remainingSec)}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                {isDone ? "Rest Complete" : "Rest"}
              </span>
            </div>
            {exerciseName && (
              <p className="truncate text-[10px] text-[#A1A1AA]">
                {exerciseName}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isDone && (
            <>
              <button
                type="button"
                onClick={() => onAdjust(-15)}
                className="font-metric rounded-lg border border-[#222228] bg-[#121215] px-2 py-1.5 text-[11px] font-semibold text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => onAdjust(30)}
                className="font-metric rounded-lg border border-[#222228] bg-[#121215] px-2 py-1.5 text-[11px] font-semibold text-[#FAFAFA] hover:border-[#FF2E4C]/50"
              >
                +30s
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onSkip}
            className="flex items-center gap-1 rounded-lg border border-[#222228] bg-[#121215] px-2.5 py-1.5 text-[11px] font-semibold text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            {isDone ? <X className="h-3.5 w-3.5" /> : <span>Skip</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
