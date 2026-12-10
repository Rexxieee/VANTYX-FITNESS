/* eslint-disable @next/next/no-img-element */
"use client";

import { useMemo, useState } from "react";
import { Dumbbell, PlayCircle, Search, X } from "lucide-react";
import {
  EXERCISE_CATALOG,
  MUSCLE_FILTER_GROUPS,
  getExerciseImageUrl,
  type CatalogExercise,
} from "@/lib/exerciseMedia";
import { ExerciseGuideModal } from "@/components/workout/ExerciseGuideModal";

const PAGE_SIZE = 12;

/**
 * Searchable, muscle-filtered exercise catalog with 2-frame visual demos.
 */
export function ExerciseLibrarySection() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMuscleId, setSelectedMuscleId] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [activeExerciseName, setActiveExerciseName] = useState<string | null>(
    null
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredExercises = useMemo(() => {
    const activeGroup = MUSCLE_FILTER_GROUPS.find(
      (group) => group.id === selectedMuscleId
    );
    const allowedMuscles =
      activeGroup && activeGroup.muscles.length > 0
        ? new Set(activeGroup.muscles.map((m) => m.toLowerCase()))
        : null;

    const query = searchQuery.trim().toLowerCase();

    return EXERCISE_CATALOG.filter((ex: CatalogExercise) => {
      if (allowedMuscles) {
        const hasMatch = ex.primaryMuscles.some((m) =>
          allowedMuscles.has(m.toLowerCase())
        );
        if (!hasMatch) return false;
      }

      if (!query) return true;

      const nameMatch = ex.name.toLowerCase().includes(query);
      const eqMatch = (ex.equipment ?? "").toLowerCase().includes(query);
      const muscleMatch = ex.primaryMuscles.some((m) =>
        m.toLowerCase().includes(query)
      );
      return nameMatch || eqMatch || muscleMatch;
    });
  }, [searchQuery, selectedMuscleId]);

  const visibleExercises = filteredExercises.slice(0, visibleCount);
  const hasMore = visibleCount < filteredExercises.length;

  function handleSelectMuscle(id: string) {
    setSelectedMuscleId(id);
    setVisibleCount(PAGE_SIZE);
  }

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setVisibleCount(PAGE_SIZE);
  }

  return (
    <section className="space-y-3 pt-1">
      <div className="flex items-center justify-between px-1">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
            Visual Exercise Library
          </h2>
          <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
            Tap any lift to preview Start &amp; Finish form positions
          </p>
        </div>
        <span className="font-metric rounded-md border border-[#222228] bg-[#121215] px-2 py-0.5 text-[10px] font-semibold text-[#FAFAFA]">
          {filteredExercises.length} lifts
        </span>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search exercise, muscle, or equipment..."
          aria-label="Search visual exercise library"
          className="w-full rounded-xl border border-[#222228] bg-[#121215] py-2.5 pl-9 pr-9 text-xs text-[#FAFAFA] placeholder-[#A1A1AA]/60 focus:border-[#FF2E4C] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => handleSearchChange("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Muscle Filter Chips */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {MUSCLE_FILTER_GROUPS.map((group) => {
          const isActive = selectedMuscleId === group.id;
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => handleSelectMuscle(group.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                isActive
                  ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FF2E4C]"
                  : "border-[#222228] bg-[#121215] text-[#A1A1AA] hover:text-[#FAFAFA]"
              }`}
            >
              {group.label}
            </button>
          );
        })}
      </div>

      {/* 2-Column Mobile Grid */}
      {visibleExercises.length === 0 ? (
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-6 text-center">
          <Dumbbell className="mx-auto h-6 w-6 text-[#A1A1AA]" />
          <p className="mt-2 text-xs font-semibold text-[#FAFAFA]">
            No matching exercises found
          </p>
          <p className="mt-1 text-[11px] text-[#A1A1AA]">
            Try clearing your search or switching muscle filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {visibleExercises.map((ex) => {
            const firstImage =
              ex.images.length > 0 ? getExerciseImageUrl(ex.images[0]) : null;
            const showThumb = Boolean(firstImage && !failedImages[firstImage]);

            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => setActiveExerciseName(ex.name)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#222228] bg-[#121215] text-left transition-colors hover:border-[#FF2E4C]/60"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#09090B]">
                  {showThumb && firstImage ? (
                    <img
                      src={firstImage}
                      alt={ex.name}
                      loading="lazy"
                      onError={() =>
                        setFailedImages((prev) => ({
                          ...prev,
                          [firstImage]: true,
                        }))
                      }
                      className="h-full w-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-105 group-hover:opacity-100"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#A1A1AA]">
                      <Dumbbell className="h-6 w-6" />
                    </div>
                  )}
                  <span className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#222228] bg-[#09090B]/80 text-[#FF2E4C]">
                    <PlayCircle className="h-3.5 w-3.5" />
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-2.5">
                  <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#FAFAFA]">
                    {ex.name}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <span className="rounded border border-[#222228] bg-[#18181C] px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                      {ex.equipment ?? "bodyweight"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Load More Pagination */}
      {hasMore && (
        <button
          type="button"
          onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#222228] bg-[#121215] py-3 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/60 hover:text-[#FF2E4C]"
        >
          <span>
            Load More ({filteredExercises.length - visibleCount} remaining)
          </span>
        </button>
      )}

      <ExerciseGuideModal
        exerciseName={activeExerciseName ?? ""}
        open={activeExerciseName !== null}
        onClose={() => setActiveExerciseName(null)}
      />
    </section>
  );
}
