"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { MoveHorizontal } from "lucide-react";
import type { ProgressPhoto } from "@/lib/types";
import { formatShortDate } from "@/lib/workoutUtils";

interface PhotoCompareSliderProps {
  photos: ProgressPhoto[];
}

function daysBetween(earlierIso: string, laterIso: string): number {
  const a = new Date(`${earlierIso}T00:00:00`).getTime();
  const b = new Date(`${laterIso}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.abs(Math.round((b - a) / (1000 * 60 * 60 * 24)));
}

export function PhotoCompareSlider({ photos }: PhotoCompareSliderProps) {
  // photos are ordered newest-first; default BEFORE = earliest, AFTER = latest
  const [beforeId, setBeforeId] = useState<string>(
    photos[photos.length - 1]?.id ?? ""
  );
  const [afterId, setAfterId] = useState<string>(photos[0]?.id ?? "");
  const [sliderPct, setSliderPct] = useState<number>(50);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  useEffect(() => {
    if (photos.length < 2) return;
    setBeforeId((prev) =>
      photos.some((p) => p.id === prev) ? prev : photos[photos.length - 1].id
    );
    setAfterId((prev) =>
      photos.some((p) => p.id === prev) ? prev : photos[0].id
    );
  }, [photos]);

  if (photos.length < 2) return null;

  const beforePhoto =
    photos.find((p) => p.id === beforeId) ?? photos[photos.length - 1];
  const afterPhoto = photos.find((p) => p.id === afterId) ?? photos[0];

  function updateFromClientX(clientX: number) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSliderPct(Math.max(2, Math.min(98, Math.round(raw * 10) / 10)));
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    updateFromClientX(e.clientX);
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  const daysDiff = daysBetween(beforePhoto.photo_date, afterPhoto.photo_date);
  const weightDelta =
    beforePhoto.weight_kg_snapshot != null &&
    afterPhoto.weight_kg_snapshot != null
      ? Math.round(
          (afterPhoto.weight_kg_snapshot - beforePhoto.weight_kg_snapshot) * 10
        ) / 10
      : null;

  return (
    <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#FAFAFA]">
            Before / After Compare
          </h2>
          <p className="font-metric mt-0.5 text-[11px] text-[#A1A1AA]">
            {weightDelta != null
              ? `${weightDelta > 0 ? "+" : ""}${weightDelta.toFixed(1)} kg over ${daysDiff} ${daysDiff === 1 ? "day" : "days"}`
              : `${daysDiff} ${daysDiff === 1 ? "day" : "days"} apart`}
          </p>
        </div>
        <span className="rounded-md border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#FF2E4C]">
          DRAG SLIDER
        </span>
      </div>

      {/* Side Selectors */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <select
          value={beforePhoto.id}
          onChange={(e) => setBeforeId(e.target.value)}
          aria-label="Select before photo"
          className="font-metric rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2 text-[11px] text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
        >
          {photos.map((p) => (
            <option key={`b-${p.id}`} value={p.id}>
              BEFORE: {formatShortDate(p.photo_date)} · {p.pose_tag.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          value={afterPhoto.id}
          onChange={(e) => setAfterId(e.target.value)}
          aria-label="Select after photo"
          className="font-metric rounded-xl border border-[#222228] bg-[#18181C] px-2.5 py-2 text-[11px] text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
        >
          {photos.map((p) => (
            <option key={`a-${p.id}`} value={p.id}>
              AFTER: {formatShortDate(p.photo_date)} · {p.pose_tag.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {/* Interactive Slider Viewport */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative aspect-[3/4] w-full cursor-ew-resize select-none overflow-hidden rounded-xl border border-[#222228] bg-[#09090B] touch-none"
      >
        {/* AFTER (base full layer) */}
        {afterPhoto.photo_url && (
          <img
            src={afterPhoto.photo_url}
            alt={`After progress ${afterPhoto.photo_date}`}
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* BEFORE (clipped left layer) */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
        >
          {beforePhoto.photo_url && (
            <img
              src={beforePhoto.photo_url}
              alt={`Before progress ${beforePhoto.photo_date}`}
              draggable={false}
              className="h-full w-full object-cover"
            />
          )}
        </div>

        {/* Vertical Crimson Divider + Handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#FF2E4C] shadow-[0_0_12px_rgba(255,46,76,0.75)]"
          style={{ left: `${sliderPct}%` }}
        >
          <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#FAFAFA] bg-[#FF2E4C] text-[#FAFAFA] shadow-lg">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>

        {/* Corner Metadata Badges */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg border border-[#222228] bg-[#09090B]/85 px-2 py-1 backdrop-blur-sm">
          <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            BEFORE · {formatShortDate(beforePhoto.photo_date)}
          </p>
          <p className="font-metric text-[10px] font-semibold text-[#FAFAFA]">
            {beforePhoto.pose_tag.toUpperCase()}
            {beforePhoto.weight_kg_snapshot != null
              ? ` · ${beforePhoto.weight_kg_snapshot}kg`
              : ""}
          </p>
        </div>

        <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-lg border border-[#FF2E4C]/40 bg-[#09090B]/85 px-2 py-1 text-right backdrop-blur-sm">
          <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#FF2E4C]">
            AFTER · {formatShortDate(afterPhoto.photo_date)}
          </p>
          <p className="font-metric text-[10px] font-semibold text-[#FAFAFA]">
            {afterPhoto.pose_tag.toUpperCase()}
            {afterPhoto.weight_kg_snapshot != null
              ? ` · ${afterPhoto.weight_kg_snapshot}kg`
              : ""}
          </p>
        </div>
      </div>
    </section>
  );
}
