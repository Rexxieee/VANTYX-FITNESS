import type {
  PendingReminderItem,
  ReminderCategory,
  ReminderStatus,
} from "@/lib/types";

export interface ReminderSettings {
  gymReminderEnabled: boolean;
  gymReminderTime: string;
  dailyHabitsEnabled: boolean;
}

export type NotificationSupportState =
  | "granted"
  | "denied"
  | "default"
  | "unsupported_ios_browser"
  | "unsupported";

export interface NotificationSupportInfo {
  state: NotificationSupportState;
  label: string;
  detail: string;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  gymReminderEnabled: true,
  gymReminderTime: "17:30",
  dailyHabitsEnabled: true,
};

const SETTINGS_STORAGE_KEY = "vantyx_reminder_settings_v1";
const NOTIFIED_STORAGE_KEY = "vantyx_reminder_notified_v1";

export function getTodayLocalIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function loadReminderSettings(): ReminderSettings {
  if (typeof window === "undefined") {
    return DEFAULT_REMINDER_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_REMINDER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
    const validTime =
      typeof parsed.gymReminderTime === "string" &&
      /^\d{2}:\d{2}$/.test(parsed.gymReminderTime)
        ? parsed.gymReminderTime
        : DEFAULT_REMINDER_SETTINGS.gymReminderTime;
    return {
      gymReminderEnabled:
        typeof parsed.gymReminderEnabled === "boolean"
          ? parsed.gymReminderEnabled
          : DEFAULT_REMINDER_SETTINGS.gymReminderEnabled,
      gymReminderTime: validTime,
      dailyHabitsEnabled:
        typeof parsed.dailyHabitsEnabled === "boolean"
          ? parsed.dailyHabitsEnabled
          : DEFAULT_REMINDER_SETTINGS.dailyHabitsEnabled,
    };
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors in restricted/private mode
  }
}

export function isCategoryEnabled(
  category: ReminderCategory,
  settings: ReminderSettings
): boolean {
  if (category === "gym") {
    return settings.gymReminderEnabled;
  }
  return settings.dailyHabitsEnabled;
}

export function filterVisiblePendingItems(
  status: ReminderStatus,
  settings: ReminderSettings
): PendingReminderItem[] {
  return status.pending_items.filter((item) =>
    isCategoryEnabled(item.key, settings)
  );
}

export function getNotificationSupportInfo(): NotificationSupportInfo {
  if (typeof window === "undefined") {
    return {
      state: "unsupported",
      label: "Checking...",
      detail: "In-app pending checklist remains active on Today.",
    };
  }

  const ua = window.navigator.userAgent || "";
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const navWithStandalone = window.navigator as Navigator & {
    standalone?: boolean;
  };
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    navWithStandalone.standalone === true;

  if (!("Notification" in window)) {
    if (isIos && !isStandalone) {
      return {
        state: "unsupported_ios_browser",
        label: "iOS Browser Mode",
        detail:
          "Install VANTYX to your Home Screen (Safari Share -> Add to Home Screen) for iOS push alerts. In-app reminders stay active on Today.",
      };
    }
    return {
      state: "unsupported",
      label: "In-App Only",
      detail:
        "This browser does not expose the Notification API. Your pending checklist still appears on Today whenever items aren't started.",
    };
  }

  const permission = window.Notification.permission;
  if (permission === "granted") {
    return {
      state: "granted",
      label: "Alerts Active",
      detail:
        "Browser notifications are enabled and fire only when an item hasn't been started yet.",
    };
  }
  if (permission === "denied") {
    return {
      state: "denied",
      label: "Blocked in Browser",
      detail:
        "OS notifications are blocked in site settings. Unstarted items will still show cleanly in the Today banner.",
    };
  }
  return {
    state: "default",
    label: "Not Enabled",
    detail:
      "Allow browser alerts to receive a gentle nudge if you haven't started your workout or logged daily habits.",
  };
}

export async function requestBrowserNotificationPermission(): Promise<NotificationSupportInfo> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return getNotificationSupportInfo();
  }
  try {
    await window.Notification.requestPermission();
  } catch {
    // Ignore permission errors in restricted contexts
  }
  return getNotificationSupportInfo();
}

export function isTimeAtOrPast(hhmm: string, now: Date = new Date()): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return false;
  const targetMinutes = Number(match[1]) * 60 + Number(match[2]);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes >= targetMinutes;
}

export function getTriggeredBrowserAlerts(
  status: ReminderStatus,
  settings: ReminderSettings,
  now: Date = new Date()
): PendingReminderItem[] {
  return filterVisiblePendingItems(status, settings).filter((item) => {
    if (item.key === "gym") {
      return isTimeAtOrPast(settings.gymReminderTime, now);
    }
    if (item.key === "weigh_in") {
      return isTimeAtOrPast("08:00", now);
    }
    if (item.key === "protein") {
      return status.meals_logged_count === 0
        ? isTimeAtOrPast("13:00", now)
        : isTimeAtOrPast("16:00", now);
    }
    if (item.key === "weekly_checkin") {
      return isTimeAtOrPast("10:00", now);
    }
    return false;
  });
}

function readNotifiedKeys(dateIso: string): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(NOTIFIED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      date?: string;
      keys?: Record<string, boolean>;
    };
    if (parsed.date !== dateIso || !parsed.keys) return {};
    return parsed.keys;
  } catch {
    return {};
  }
}

function writeNotifiedKeys(dateIso: string, keys: Record<string, boolean>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      NOTIFIED_STORAGE_KEY,
      JSON.stringify({ date: dateIso, keys })
    );
  } catch {
    // Ignore storage errors
  }
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration("/sw.js");
    if (existing) return existing;
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

async function fireBrowserNotification(
  title: string,
  body: string,
  tag: string,
  route: string = "/"
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    window.Notification.permission !== "granted"
  ) {
    return false;
  }

  const options: NotificationOptions = {
    body,
    icon: "/icons/icon-192.png",
    tag,
    data: { route },
  };

  // Prefer ServiceWorkerRegistration.showNotification() — required on Android Chrome PWAs.
  if ("serviceWorker" in navigator) {
    try {
      const reg = await registerNotificationServiceWorker();
      const activeReg = reg ?? (await navigator.serviceWorker.ready);
      if (activeReg && typeof activeReg.showNotification === "function") {
        await activeReg.showNotification(title, options);
        return true;
      }
    } catch {
      // Fall through to window.Notification fallback
    }
  }

  try {
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export async function dispatchPendingBrowserNotifications(
  status: ReminderStatus,
  settings: ReminderSettings,
  now: Date = new Date()
): Promise<number> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    window.Notification.permission !== "granted"
  ) {
    return 0;
  }

  const triggered = getTriggeredBrowserAlerts(status, settings, now);
  if (triggered.length === 0) return 0;

  const sentMap = readNotifiedKeys(status.date);
  let sentCount = 0;

  for (const item of triggered) {
    if (sentMap[item.key]) continue;
    const sent = await fireBrowserNotification(
      `VANTYX · ${item.title}`,
      item.description,
      `vantyx-${status.date}-${item.key}`,
      item.route
    );
    if (sent) {
      sentMap[item.key] = true;
      sentCount += 1;
    }
  }

  if (sentCount > 0) {
    writeNotifiedKeys(status.date, sentMap);
  }
  return sentCount;
}

export async function sendTestNotification(
  item: PendingReminderItem
): Promise<boolean> {
  return fireBrowserNotification(
    `VANTYX Test · ${item.title}`,
    item.description,
    `vantyx-test-${item.key}`,
    item.route
  );
}
