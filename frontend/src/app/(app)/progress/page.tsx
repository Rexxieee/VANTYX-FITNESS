"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Dumbbell,
  Loader2,
  RefreshCw,
  Scale,
  TrendingUp,
} from "lucide-react";
import {
  getProgressPhotos,
  getStrengthProgress,
  getWeighIns,
} from "@/lib/api";
import type {
  PoseTag,
  ProgressPhoto,
  StrengthProgressResponse,
  WeighInSummary,
} from "@/lib/types";
import { PhotoVaultSection } from "@/components/progress/PhotoVaultSection";
import { StrengthChartsSection } from "@/components/progress/StrengthChartsSection";
import { WeightTrackerSection } from "@/components/progress/WeightTrackerSection";

type ProgressTab = "weight" | "strength" | "photos";

const EMPTY_WEIGHINS: WeighInSummary = {
  points: [],
  latest_weight_kg: null,
  current_7d_avg_kg: null,
  prev_7d_avg_kg: null,
  weekly_delta_kg: null,
};

const EMPTY_STRENGTH: StrengthProgressResponse = {
  exercises: [],
  total_prs: 0,
  total_sessions_with_sets: 0,
};

export default function ProgressPage() {
  const [activeTab, setActiveTab] = useState<ProgressTab>("weight");
  const [timeframeDays, setTimeframeDays] = useState<14 | 30 | 90>(90);
  const [poseFilter, setPoseFilter] = useState<"all" | PoseTag>("all");

  const [weighInSummary, setWeighInSummary] =
    useState<WeighInSummary>(EMPTY_WEIGHINS);
  const [strength, setStrength] =
    useState<StrengthProgressResponse>(EMPTY_STRENGTH);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [weighinsRes, strengthRes, photosRes] = await Promise.allSettled([
      getWeighIns(timeframeDays),
      getStrengthProgress(),
      getProgressPhotos(poseFilter === "all" ? undefined : poseFilter),
    ]);

    if (
      weighinsRes.status === "rejected" &&
      strengthRes.status === "rejected" &&
      photosRes.status === "rejected"
    ) {
      const reason = weighinsRes.reason;
      setError(
        reason instanceof Error
          ? reason.message
          : "Failed to load Progress & Analytics."
      );
      setLoading(false);
      return;
    }

    if (weighinsRes.status === "fulfilled") {
      setWeighInSummary(weighinsRes.value);
    }
    if (strengthRes.status === "fulfilled") {
      setStrength(strengthRes.value);
    }
    if (photosRes.status === "fulfilled") {
      setPhotos(photosRes.value);
    }

    setLoading(false);
  }, [timeframeDays, poseFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const refreshWeighIns = useCallback(async () => {
    const data = await getWeighIns(timeframeDays);
    setWeighInSummary(data);
  }, [timeframeDays]);

  const refreshPhotos = useCallback(async () => {
    const data = await getProgressPhotos(
      poseFilter === "all" ? undefined : poseFilter
    );
    setPhotos(data);
  }, [poseFilter]);

  return (
    <div className="space-y-4 px-4 py-5">
      {/* Header */}
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
          <TrendingUp className="h-5 w-5 text-[#FF2E4C]" />
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#FF2E4C]">
            Analytics &amp; Physique
          </p>
          <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
            Progress
          </h1>
        </div>
      </header>

      {/* Segmented Top Sub-Nav */}
      <nav
        aria-label="Progress sections"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#222228] bg-[#121215] p-1.5"
      >
        {(
          [
            { id: "weight", label: "Weight", icon: Scale },
            { id: "strength", label: "Strength", icon: Dumbbell },
            { id: "photos", label: "Photos", icon: Camera },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#FF2E4C] text-[#FAFAFA]"
                  : "text-[#A1A1AA] hover:text-[#FAFAFA]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast */}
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
            Loading Analytics
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#FF2E4C]/40 bg-[#121215] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Could Not Load Analytics
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA]">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {activeTab === "weight" && (
            <WeightTrackerSection
              summary={weighInSummary}
              timeframeDays={timeframeDays}
              onChangeTimeframe={(days) => setTimeframeDays(days)}
              onUpdated={refreshWeighIns}
              onToast={setToast}
            />
          )}

          {activeTab === "strength" && (
            <StrengthChartsSection strength={strength} />
          )}

          {activeTab === "photos" && (
            <PhotoVaultSection
              photos={photos}
              poseFilter={poseFilter}
              latestWeightKg={weighInSummary.latest_weight_kg}
              onChangePoseFilter={(pose) => setPoseFilter(pose)}
              onRefresh={refreshPhotos}
              onToast={setToast}
            />
          )}
        </>
      )}
    </div>
  );
}
