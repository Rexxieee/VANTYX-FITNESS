"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Dumbbell,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import { ApiError, getReminderStatus } from "@/lib/api";
import {
  DEFAULT_REMINDER_SETTINGS,
  filterVisiblePendingItems,
  getNotificationSupportInfo,
  getTodayLocalIso,
  loadReminderSettings,
  requestBrowserNotificationPermission,
  saveReminderSettings,
  sendTestNotification,
  type NotificationSupportInfo,
  type ReminderSettings,
} from "@/lib/reminders";
import type { PendingReminderItem, ReminderStatus } from "@/lib/types";

interface ToggleSwitchProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
}

function ToggleSwitch({ checked, onToggle, label }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked
          ? "border-[#FF2E4C] bg-[#FF2E4C]"
          : "border-[#222228] bg-[#18181C]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-[#FAFAFA] transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

interface TestCheckPreview {
  status: ReminderStatus;
  triggered: PendingReminderItem[];
  suppressed: string[];
  browserNotificationSent: boolean;
}

function getSuppressedLabels(status: ReminderStatus): string[] {
  const labels: string[] = [];
  if (status.gym_started) labels.push("Workout started");
  if (status.weigh_in_logged) labels.push("Weigh-in logged");
  if (status.protein_on_track) labels.push("Protein on track");
  if (status.weekly_checkin_done) labels.push("Weekly check-in done");
  return labels;
}

export function SmartRemindersSettings() {
  const [settings, setSettings] = useState<ReminderSettings>(
    DEFAULT_REMINDER_SETTINGS
  );
  const [hydrated, setHydrated] = useState(false);
  const [notifInfo, setNotifInfo] = useState<NotificationSupportInfo>(() =>
    getNotificationSupportInfo()
  );
  const [requestingPermission, setRequestingPermission] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testPreview, setTestPreview] = useState<TestCheckPreview | null>(null);

  useEffect(() => {
    setSettings(loadReminderSettings());
    setNotifInfo(getNotificationSupportInfo());
    setHydrated(true);
  }, []);

  function updateSettings(next: ReminderSettings) {
    setSettings(next);
    saveReminderSettings(next);
  }

  async function handleRequestPermission() {
    setRequestingPermission(true);
    try {
      const updated = await requestBrowserNotificationPermission();
      setNotifInfo(updated);
    } finally {
      setRequestingPermission(false);
    }
  }

  async function handleTestReminderCheck() {
    setTesting(true);
    setTestError(null);
    try {
      const now = new Date();
      const status = await getReminderStatus(
        getTodayLocalIso(now),
        now.getHours()
      );
      const triggered = filterVisiblePendingItems(status, settings);
      const suppressed = getSuppressedLabels(status);
      const browserNotificationSent =
        triggered.length > 0 ? await sendTestNotification(triggered[0]) : false;

      setTestPreview({
        status,
        triggered,
        suppressed,
        browserNotificationSent,
      });
    } catch (err) {
      setTestError(
        err instanceof ApiError
          ? err.detail
          : "Could not evaluate reminder status right now."
      );
    } finally {
      setTesting(false);
    }
  }

  const notifBadgeClasses =
    notifInfo.state === "granted"
      ? "border-[#22C55E]/30 bg-[#22C55E]/15 text-[#22C55E]"
      : notifInfo.state === "default"
        ? "border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] text-[#FF2E4C]"
        : "border-[#F59E0B]/30 bg-[#F59E0B]/15 text-[#F59E0B]";

  return (
    <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14]">
            <Bell className="h-4 w-4 text-[#FF2E4C]" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA]">Smart Reminders</h2>
            <p className="text-[11px] text-[#A1A1AA]">
              Conditional nudges — silent once you start or log
            </p>
          </div>
        </div>
        <span className="rounded-md border border-[#222228] bg-[#18181C] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
          CONDITIONAL
        </span>
      </div>

      {/* Gym Reminder Toggle + Window */}
      <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Dumbbell className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
            <div>
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Gym Reminder (&ldquo;Haven&apos;t started workout&rdquo;)
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                Only alerts if today&apos;s workout session hasn&apos;t been
                started or completed yet.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={settings.gymReminderEnabled}
            label="Toggle gym reminder"
            onToggle={() =>
              updateSettings({
                ...settings,
                gymReminderEnabled: !settings.gymReminderEnabled,
              })
            }
          />
        </div>

        {hydrated && settings.gymReminderEnabled && (
          <div className="flex items-center justify-between gap-3 border-t border-[#222228] pt-2.5">
            <label
              htmlFor="gym-reminder-time"
              className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]"
            >
              <Clock className="h-3.5 w-3.5 text-[#FF2E4C]" />
              <span>Alert Window</span>
            </label>
            <input
              id="gym-reminder-time"
              type="time"
              value={settings.gymReminderTime}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  gymReminderTime: e.target.value || "17:30",
                })
              }
              className="font-metric rounded-lg border border-[#222228] bg-[#121215] px-2.5 py-1.5 text-xs font-semibold text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Daily Habits & Check-Ins Toggle */}
      <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
            <div>
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Daily Habits &amp; Check-Ins (&ldquo;Haven&apos;t logged
                yet&rdquo;)
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                Covers morning weigh-in, late-day protein check, and Sunday
                weekly check-in. Suppressed automatically once logged.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={settings.dailyHabitsEnabled}
            label="Toggle daily habits and check-ins reminder"
            onToggle={() =>
              updateSettings({
                ...settings,
                dailyHabitsEnabled: !settings.dailyHabitsEnabled,
              })
            }
          />
        </div>
      </div>

      {/* Browser / PWA Notification Permission Status */}
      <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {notifInfo.state === "granted" ? (
              <Bell className="h-3.5 w-3.5 text-[#22C55E]" />
            ) : (
              <BellOff className="h-3.5 w-3.5 text-[#A1A1AA]" />
            )}
            <span className="text-xs font-semibold text-[#FAFAFA]">
              Browser / PWA Alerts
            </span>
          </div>
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${notifBadgeClasses}`}
          >
            {notifInfo.label}
          </span>
        </div>

        <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
          {notifInfo.detail}
        </p>

        {hydrated && notifInfo.state === "default" && (
          <button
            type="button"
            onClick={handleRequestPermission}
            disabled={requestingPermission}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF2E4C]/50 bg-[#FF2E4C]/[0.14] px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAFAFA] transition-colors hover:bg-[#FF2E4C]/25 disabled:opacity-60"
          >
            {requestingPermission ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Bell className="h-3.5 w-3.5 text-[#FF2E4C]" />
            )}
            <span>Enable Browser Alerts</span>
          </button>
        )}
      </div>

      {/* Test Reminder Check CTA + Live Preview */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={handleTestReminderCheck}
          disabled={testing}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:opacity-60"
        >
          {testing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>CHECKING STATUS...</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Test Reminder Check</span>
            </>
          )}
        </button>

        {testError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2.5 text-xs text-[#FAFAFA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
            <span>{testError}</span>
          </div>
        )}

        {testPreview && (
          <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                LIVE PREVIEW · {testPreview.status.date}
              </span>
              {testPreview.triggered.length === 0 ? (
                <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#22C55E]">
                  ALL CLEAR
                </span>
              ) : (
                <span className="rounded bg-[#FF2E4C]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FF2E4C]">
                  {testPreview.triggered.length} WOULD TRIGGER
                </span>
              )}
            </div>

            {testPreview.triggered.length === 0 ? (
              <div className="flex items-start gap-2 text-xs text-[#22C55E]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  No pending reminders right now — everything enabled has
                  already been started or logged today.
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                {testPreview.triggered.map((item) => (
                  <Link
                    key={item.key}
                    href={item.route}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#222228] bg-[#121215] px-3 py-2 transition-colors hover:border-[#FF2E4C]/50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#FAFAFA]">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        {item.description}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold text-[#FF2E4C]">
                      <span>{item.cta_label}</span>
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </Link>
                ))}
                <p className="text-[11px] text-[#A1A1AA]">
                  {testPreview.browserNotificationSent
                    ? "Browser test notification dispatched."
                    : notifInfo.state === "granted"
                      ? "In-app preview shown (your browser blocked or suppressed the OS popup)."
                      : "In-app preview shown (enable browser alerts above for OS push popups)."}
                </p>
              </div>
            )}

            {testPreview.suppressed.length > 0 && (
              <p className="border-t border-[#222228] pt-2 text-[11px] text-[#A1A1AA]">
                Suppressed (done):{" "}
                <span className="text-[#22C55E]">
                  {testPreview.suppressed.join(" · ")}
                </span>
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
