"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, Check, Loader2 } from "lucide-react";
import { ApiError, upsertProfile } from "@/lib/api";
import type {
  ActivityLevel,
  Goal,
  Profile,
  ProfileUpsertPayload,
  Sex,
} from "@/lib/types";
import { VantyxMark } from "@/components/VantyxMark";

interface ProfileFormProps {
  initialProfile?: Profile | null;
  onSaved: (profile: Profile) => void;
  onCancel?: () => void;
}

const ACTIVITY_OPTIONS: {
  value: ActivityLevel;
  label: string;
  sublabel: string;
}[] = [
  { value: "sedentary", label: "Sedentary", sublabel: "Desk job, minimal steps" },
  { value: "light", label: "Light", sublabel: "1–3 light sessions / wk" },
  { value: "moderate", label: "Moderate", sublabel: "3–5 training days / wk" },
  { value: "active", label: "Active", sublabel: "5–6 intense days / wk" },
  { value: "very_active", label: "Very Active", sublabel: "Daily heavy training + labor" },
];

const GOAL_OPTIONS: {
  value: Goal;
  label: string;
  badge: string;
  description: string;
}[] = [
  {
    value: "cut",
    label: "Cut",
    badge: "-400 kcal",
    description: "Strip body fat while locking in strength.",
  },
  {
    value: "recomp",
    label: "Recomp",
    badge: "Maintenance",
    description: "Hold weight steady while trading fat for lean mass.",
  },
  {
    value: "lean_bulk",
    label: "Lean Bulk",
    badge: "+250 kcal",
    description: "Controlled surplus for clean hypertrophy.",
  },
];

const GYM_DAYS = [2, 3, 4, 5, 6, 7] as const;

export function ProfileForm({
  initialProfile,
  onSaved,
  onCancel,
}: ProfileFormProps) {
  const isEditing = Boolean(initialProfile);

  const [fullName, setFullName] = useState(initialProfile?.full_name ?? "");
  const [weightKg, setWeightKg] = useState(
    initialProfile?.weight_kg != null ? String(initialProfile.weight_kg) : ""
  );
  const [heightCm, setHeightCm] = useState(
    initialProfile?.height_cm != null ? String(initialProfile.height_cm) : ""
  );
  const [age, setAge] = useState(
    initialProfile?.age != null ? String(initialProfile.age) : ""
  );
  const [sex, setSex] = useState<Sex>(initialProfile?.sex ?? "male");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    initialProfile?.activity_level ?? "moderate"
  );
  const [goal, setGoal] = useState<Goal>(initialProfile?.goal ?? "lean_bulk");
  const [gymDays, setGymDays] = useState<number>(
    initialProfile?.gym_days_per_week ?? 4
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsedWeight = Number(weightKg);
    const parsedHeight = Number(heightCm);
    const parsedAge = Number(age);

    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || parsedWeight > 500) {
      setError("Enter a valid weight in kg (1–500).");
      return;
    }
    if (!Number.isFinite(parsedHeight) || parsedHeight <= 0 || parsedHeight > 300) {
      setError("Enter a valid height in cm (1–300).");
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge <= 0 || parsedAge >= 130) {
      setError("Enter a valid age (1–129).");
      return;
    }

    const payload: ProfileUpsertPayload = {
      full_name: fullName.trim() || null,
      weight_kg: parsedWeight,
      height_cm: parsedHeight,
      age: parsedAge,
      sex,
      activity_level: activityLevel,
      goal,
      gym_days_per_week: gymDays,
    };

    setSubmitting(true);
    try {
      const saved = await upsertProfile(payload);
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to save profile calibration. Try again.");
      }
      setSubmitting(false);
    }
  }

  return (
    <section className="px-4 py-6">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {isEditing && onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Back to Today Dashboard"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/60"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <VantyxMark size={36} />
          )}
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#FF2E4C]">
              {isEditing ? "Recalibrate Targets" : "Initial Setup"}
            </p>
            <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
              VANTYX Calibration
            </h1>
          </div>
        </div>
      </div>

      <p className="mb-5 text-xs leading-relaxed text-[#A1A1AA]">
        Your biometrics feed the deterministic Mifflin-St Jeor math engine to lock
        in exact daily calorie and macro targets.
      </p>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Full Name */}
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-4 space-y-4">
          <div>
            <label
              htmlFor="full_name"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
            >
              Full Name
            </label>
            <input
              id="full_name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Rex"
              className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
            />
          </div>

          {/* Biometrics grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="weight_kg"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Weight (kg)
              </label>
              <input
                id="weight_kg"
                type="number"
                step="0.1"
                min="20"
                max="300"
                required
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="80.0"
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
              />
            </div>

            <div>
              <label
                htmlFor="height_cm"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Height (cm)
              </label>
              <input
                id="height_cm"
                type="number"
                step="0.5"
                min="100"
                max="250"
                required
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                placeholder="180"
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
              />
            </div>

            <div>
              <label
                htmlFor="age"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Age
              </label>
              <input
                id="age"
                type="number"
                min="13"
                max="120"
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="25"
                className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
              />
            </div>
          </div>

          {/* Sex */}
          <div>
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
              Biological Sex
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {(["male", "female"] as const).map((option) => {
                const selected = sex === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSex(option)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                      selected
                        ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                        : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Goal Tactile Cards */}
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <span className="mb-2.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            Primary Goal
          </span>
          <div className="space-y-2">
            {GOAL_OPTIONS.map((option) => {
              const selected = goal === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setGoal(option.value)}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14]"
                      : "border-[#222228] bg-[#18181C] hover:border-[#222228]/80"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#FAFAFA]">
                        {option.label}
                      </span>
                      <span
                        className={`font-metric rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          selected
                            ? "bg-[#FF2E4C] text-[#FAFAFA]"
                            : "bg-[#222228] text-[#A1A1AA]"
                        }`}
                      >
                        {option.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#A1A1AA]">
                      {option.description}
                    </p>
                  </div>
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      selected
                        ? "border-[#FF2E4C] bg-[#FF2E4C] text-[#FAFAFA]"
                        : "border-[#222228] bg-[#121215]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Activity Level */}
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <label
            htmlFor="activity_level"
            className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
          >
            Activity Level
          </label>
          <div className="grid grid-cols-1 gap-2">
            {ACTIVITY_OPTIONS.map((option) => {
              const selected = activityLevel === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setActivityLevel(option.value)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  <span className="text-xs font-semibold text-[#FAFAFA]">
                    {option.label}
                  </span>
                  <span className="text-[11px] text-[#A1A1AA]">
                    {option.sublabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Gym Days / Week */}
        <div className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
              Gym Days / Week
            </span>
            <span className="font-metric text-xs font-semibold text-[#FF2E4C]">
              {gymDays} DAYS
            </span>
          </div>
          <div className="grid grid-cols-6 gap-2">
            {GYM_DAYS.map((day) => {
              const selected = gymDays === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setGymDays(day)}
                  className={`font-metric rounded-xl border py-2.5 text-sm font-semibold transition-colors ${
                    selected
                      ? "border-[#FF2E4C] bg-[#FF2E4C] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3.5 py-3 text-xs text-[#FAFAFA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3.5 text-sm font-semibold tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>CALCULATING TARGETS...</span>
            </>
          ) : (
            <span>{isEditing ? "UPDATE CALIBRATION" : "LOCK IN TARGETS"}</span>
          )}
        </button>
      </form>
    </section>
  );
}
