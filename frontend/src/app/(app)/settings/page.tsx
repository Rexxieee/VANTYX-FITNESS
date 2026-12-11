"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, LogOut, SlidersHorizontal } from "lucide-react";
import { ApiError, getProfile } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { ProfileForm } from "@/components/ProfileForm";
import { SmartRemindersSettings } from "@/components/reminders/SmartRemindersSettings";

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getProfile();
      setProfile(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await supabase.auth.signOut();
        router.replace("/login");
        return;
      }
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (editingProfile) {
    return (
      <ProfileForm
        initialProfile={profile}
        onSaved={(saved) => {
          setProfile(saved);
          setEditingProfile(false);
        }}
        onCancel={() => setEditingProfile(false)}
      />
    );
  }

  return (
    <div className="space-y-4 px-4 py-5">
      {/* Header */}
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
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#FF2E4C]">
              Preferences
            </p>
            <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
              Settings &amp; Reminders
            </h1>
          </div>
        </div>
      </header>

      {/* Smart Reminders Section */}
      <SmartRemindersSettings />

      {/* Profile & Target Calibration Card */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#FF2E4C]" />
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              Profile &amp; Macro Targets
            </h2>
          </div>
          {profile && (
            <span className="rounded-md border border-[#222228] bg-[#18181C] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#A1A1AA]">
              {profile.goal.replace("_", " ")}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-2 text-xs text-[#A1A1AA]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF2E4C]" />
            <span>Loading calibration...</span>
          </div>
        ) : profile ? (
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#222228] bg-[#18181C] p-3 text-center">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                Calories
              </p>
              <p className="font-metric mt-0.5 text-sm font-bold text-[#FAFAFA]">
                {profile.target_kcal ?? "—"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                Protein
              </p>
              <p className="font-metric mt-0.5 text-sm font-bold text-[#22C55E]">
                {profile.target_protein_g != null
                  ? `${profile.target_protein_g}g`
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                Split
              </p>
              <p className="font-metric mt-0.5 text-sm font-bold text-[#FF2E4C]">
                {profile.gym_days_per_week ?? 4}d/wk
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#A1A1AA]">
            Complete calibration to set your daily calorie and protein targets.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setEditingProfile(true)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#FF2E4C]" />
            <span>{profile ? "Recalibrate" : "Set Up Profile"}</span>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs font-semibold text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>
    </div>
  );
}
