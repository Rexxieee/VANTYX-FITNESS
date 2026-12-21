"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Footprints,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { getActivitySummary, getProfile } from "@/lib/api";
import { getTodayLocalIso } from "@/lib/reminders";
import type { ActivitySummary, Profile } from "@/lib/types";
import { ActivityStatsCard } from "@/components/activity/ActivityStatsCard";
import { BackgroundSyncCard } from "@/components/activity/BackgroundSyncCard";
import { LiveMotionTracker } from "@/components/activity/LiveMotionTracker";

export default function ActivityPage() {
  const [summary, setSummary] = useState<ActivitySummary | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [summaryRes, profileRes] = await Promise.allSettled([
      getActivitySummary(14, getTodayLocalIso()),
      getProfile(),
    ]);

    if (profileRes.status === "fulfilled") {
      setProfile(profileRes.value);
    }

    if (summaryRes.status === "fulfilled") {
      setSummary(summaryRes.value);
      setLoading(false);
      return;
    }

    const reason = summaryRes.reason;
    setError(
      reason instanceof Error
        ? reason.message
        : "Failed to load Movement & Step Tracking."
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const refreshSummary = useCallback(async () => {
    const updated = await getActivitySummary(14, getTodayLocalIso());
    setSummary(updated);
  }, []);

  const weightKg = profile?.weight_kg ?? 70;
  const heightCm = profile?.height_cm ?? 175;

  return (
    <div className="space-y-4 px-4 py-5">
      {/* Header with Back Button */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label="Back to Today Dashboard"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#FF2E4C]">
              NEAT &amp; Telemetry
            </p>
            <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
              Movement &amp; Steps
            </h1>
          </div>
        </div>

        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
          <Footprints className="h-4 w-4 text-[#FF2E4C]" />
        </div>
      </header>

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
            Syncing Activity
          </p>
        </div>
      ) : error || !summary ? (
        <div className="rounded-2xl border border-[#FF2E4C]/40 bg-[#121215] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Could Not Load Activity
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                {error || "Ensure migration 002_activity_tracking.sql has been applied."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          <LiveMotionTracker
            weightKg={weightKg}
            heightCm={heightCm}
            onSaved={refreshSummary}
            onToast={setToast}
          />

          <BackgroundSyncCard
            onSynced={refreshSummary}
            onToast={setToast}
          />

          <ActivityStatsCard
            summary={summary}
            onUpdated={refreshSummary}
            onToast={setToast}
          />
        </>
      )}
    </div>
  );
}
