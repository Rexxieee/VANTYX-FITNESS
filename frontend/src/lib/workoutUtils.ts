import type { WorkoutHistoryItem, WorkoutTemplate } from "@/lib/types";

/**
 * Determine the next scheduled workout template based on the latest completed session.
 */
export function pickNextTemplate(
  templates: WorkoutTemplate[],
  history: WorkoutHistoryItem[]
): WorkoutTemplate | null {
  if (templates.length === 0) return null;
  if (history.length === 0) return templates[0];

  const latest = history[0];
  let idx = -1;
  if (latest.template_id) {
    idx = templates.findIndex((t) => t.id === latest.template_id);
  }
  if (idx === -1) {
    idx = templates.findIndex(
      (t) => t.day_name.toLowerCase() === latest.day_name.toLowerCase()
    );
  }

  if (idx === -1) return templates[0];
  return templates[(idx + 1) % templates.length];
}

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  })
    .format(parsed)
    .toUpperCase();
}
