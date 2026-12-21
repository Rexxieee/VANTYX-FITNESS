import { supabase } from "@/lib/supabase";
import type {
  ActiveWorkoutSession,
  ActivityLogPayload,
  ActivitySummary,
  ActivitySyncConfig,
  ActivityWebhookResult,
  ApplyCheckinResult,
  CoachChatResult,
  CoachMessage,
  CompleteSessionPayload,
  DailyActivityDay,
  DailyDietSummary,
  ExerciseTarget,
  GenerateSplitPayload,
  GenerateSplitResult,
  LogSetPayload,
  MealAnalysisPreview,
  MealLog,
  MealLogCreatePayload,
  MealPlanRequest,
  MealPlanResponse,
  Profile,
  ProfileUpsertPayload,
  ProgressPhoto,
  ReminderStatus,
  SessionSummary,
  StapleFood,
  StapleFoodCreatePayload,
  StartSessionPayload,
  StrengthProgressResponse,
  WeeklyCheckin,
  WeighInLogResult,
  WeighInSummary,
  WorkoutHistoryItem,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from "@/lib/types";

export function resolveApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");

  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(configured);
      const isLocalApi =
        parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
      const browserHost = window.location.hostname;
      const isBrowserLan =
        Boolean(browserHost) &&
        browserHost !== "localhost" &&
        browserHost !== "127.0.0.1";

      if (isLocalApi && isBrowserLan) {
        parsed.hostname = browserHost;
        if (!parsed.port) {
          parsed.port = "8000";
        }
        return parsed.toString().replace(/\/+$/, "");
      }
    } catch {
      // Fall back to configured URL if unparseable
    }
  }

  return configured;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function extractErrorDetail(body: unknown, fallback: string): string {
  if (typeof body === "object" && body !== null && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (typeof first === "object" && first !== null && "msg" in first) {
        return String((first as { msg: unknown }).msg);
      }
    }
  }
  return fallback;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new ApiError(401, "Session expired. Please sign in again.");
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${session.access_token}`);
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const apiBaseUrl = resolveApiBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${normalizedPath}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      `Unable to reach VANTYX API at ${apiBaseUrl}. Ensure the backend server is running.`
    );
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const detail = extractErrorDetail(
      parsed,
      `Request failed with status ${response.status}`
    );
    throw new ApiError(response.status, detail);
  }

  return parsed as T;
}

export function getProfile(): Promise<Profile> {
  return apiFetch<Profile>("/api/profile", { method: "GET" });
}

export function upsertProfile(
  payload: ProfileUpsertPayload
): Promise<Profile> {
  return apiFetch<Profile>("/api/profile", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getStaples(): Promise<StapleFood[]> {
  return apiFetch<StapleFood[]>("/api/staples", { method: "GET" });
}

export function createStaple(
  payload: StapleFoodCreatePayload
): Promise<StapleFood> {
  return apiFetch<StapleFood>("/api/staples", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteStaple(
  stapleId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/staples/${stapleId}`, {
    method: "DELETE",
  });
}

export function getDailyDietSummary(
  targetDate?: string
): Promise<DailyDietSummary> {
  const query = targetDate
    ? `?target_date=${encodeURIComponent(targetDate)}`
    : "";
  return apiFetch<DailyDietSummary>(`/api/diet/summary${query}`, {
    method: "GET",
  });
}

export function analyzeMeal(formData: FormData): Promise<MealAnalysisPreview> {
  return apiFetch<MealAnalysisPreview>("/api/diet/analyze", {
    method: "POST",
    body: formData,
  });
}

export function createMealLog(
  payload: MealLogCreatePayload
): Promise<MealLog> {
  return apiFetch<MealLog>("/api/diet/meals", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteMealLog(
  mealId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/diet/meals/${mealId}`, {
    method: "DELETE",
  });
}

export function cleanupUnconfirmedMealPhoto(
  photo_path: string
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>("/api/diet/photos/cleanup", {
    method: "POST",
    body: JSON.stringify({ photo_path }),
  });
}

export function generateMealPlan(
  payload: MealPlanRequest
): Promise<MealPlanResponse> {
  return apiFetch<MealPlanResponse>("/api/diet/meal-plan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getWorkoutTemplates(): Promise<WorkoutTemplate[]> {
  return apiFetch<WorkoutTemplate[]>("/api/workouts/templates", {
    method: "GET",
  });
}

export function generateWorkoutSplit(
  payload: GenerateSplitPayload
): Promise<GenerateSplitResult> {
  return apiFetch<GenerateSplitResult>("/api/workouts/generate-split", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getTemplateTargets(
  templateId: string
): Promise<ExerciseTarget[]> {
  return apiFetch<ExerciseTarget[]>(
    `/api/workouts/templates/${templateId}/targets`,
    { method: "GET" }
  );
}

export function getActiveWorkoutSession(): Promise<ActiveWorkoutSession | null> {
  return apiFetch<ActiveWorkoutSession | null>("/api/workouts/sessions/active", {
    method: "GET",
  });
}

export function startWorkoutSession(
  payload: StartSessionPayload
): Promise<WorkoutSession> {
  return apiFetch<WorkoutSession>("/api/workouts/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logWorkoutSet(
  sessionId: string,
  payload: LogSetPayload
): Promise<WorkoutSet> {
  return apiFetch<WorkoutSet>(`/api/workouts/sessions/${sessionId}/sets`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteWorkoutSet(
  setId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/workouts/sets/${setId}`,
    { method: "DELETE" }
  );
}

export function discardWorkoutSession(
  sessionId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/workouts/sessions/${sessionId}`,
    { method: "DELETE" }
  );
}

export function completeWorkoutSession(
  sessionId: string,
  payload: CompleteSessionPayload
): Promise<SessionSummary> {
  return apiFetch<SessionSummary>(
    `/api/workouts/sessions/${sessionId}/complete`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function getWorkoutHistory(): Promise<WorkoutHistoryItem[]> {
  return apiFetch<WorkoutHistoryItem[]>("/api/workouts/history", {
    method: "GET",
  });
}

export function getWeighIns(
  days: number = 90,
  targetDate?: string
): Promise<WeighInSummary> {
  const params = new URLSearchParams({ days: String(days) });
  if (targetDate) {
    params.set("target_date", targetDate);
  }
  return apiFetch<WeighInSummary>(`/api/progress/weighins?${params.toString()}`, {
    method: "GET",
  });
}

export function logWeighIn(payload: {
  weight_kg: number;
  weigh_date?: string;
}): Promise<WeighInLogResult> {
  return apiFetch<WeighInLogResult>("/api/progress/weighins", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteWeighIn(
  id: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/progress/weighins/${id}`,
    { method: "DELETE" }
  );
}

export function getStrengthProgress(): Promise<StrengthProgressResponse> {
  return apiFetch<StrengthProgressResponse>("/api/progress/strength", {
    method: "GET",
  });
}

export function getProgressPhotos(
  poseTag?: string
): Promise<ProgressPhoto[]> {
  const query = poseTag
    ? `?pose_tag=${encodeURIComponent(poseTag)}`
    : "";
  return apiFetch<ProgressPhoto[]>(`/api/progress/photos${query}`, {
    method: "GET",
  });
}

export function uploadProgressPhoto(
  formData: FormData
): Promise<ProgressPhoto> {
  return apiFetch<ProgressPhoto>("/api/progress/photos", {
    method: "POST",
    body: formData,
  });
}

export function deleteProgressPhoto(
  id: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/progress/photos/${id}`,
    { method: "DELETE" }
  );
}

export function getCoachMessages(limit: number = 40): Promise<CoachMessage[]> {
  return apiFetch<CoachMessage[]>(`/api/coach/messages?limit=${limit}`, {
    method: "GET",
  });
}

export function sendCoachMessage(
  message: string,
  targetDate?: string
): Promise<CoachChatResult> {
  const query = targetDate
    ? `?target_date=${encodeURIComponent(targetDate)}`
    : "";
  return apiFetch<CoachChatResult>(`/api/coach/chat${query}`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function clearCoachMessages(): Promise<{ cleared: boolean }> {
  return apiFetch<{ cleared: boolean }>("/api/coach/messages", {
    method: "DELETE",
  });
}

export function getWeeklyCheckins(
  limit: number = 8
): Promise<WeeklyCheckin[]> {
  return apiFetch<WeeklyCheckin[]>(`/api/coach/checkins?limit=${limit}`, {
    method: "GET",
  });
}

export function generateWeeklyCheckin(
  targetDate?: string
): Promise<WeeklyCheckin> {
  const query = targetDate
    ? `?target_date=${encodeURIComponent(targetDate)}`
    : "";
  return apiFetch<WeeklyCheckin>(`/api/coach/checkins/generate${query}`, {
    method: "POST",
  });
}

export function applyWeeklyCheckin(
  checkinId: string
): Promise<ApplyCheckinResult> {
  return apiFetch<ApplyCheckinResult>(
    `/api/coach/checkins/${checkinId}/apply`,
    { method: "POST" }
  );
}

export function getActivitySummary(
  days: number = 14,
  targetDate?: string
): Promise<ActivitySummary> {
  const params = new URLSearchParams({ days: String(days) });
  if (targetDate) {
    params.set("target_date", targetDate);
  }
  return apiFetch<ActivitySummary>(`/api/activity/summary?${params.toString()}`, {
    method: "GET",
  });
}

export function getReminderStatus(
  targetDate?: string,
  localHour?: number
): Promise<ReminderStatus> {
  const params = new URLSearchParams();
  if (targetDate) {
    params.set("target_date", targetDate);
  }
  if (typeof localHour === "number" && Number.isInteger(localHour)) {
    params.set("local_hour", String(localHour));
  }
  const query = params.toString();
  return apiFetch<ReminderStatus>(
    `/api/reminders/status${query ? `?${query}` : ""}`,
    { method: "GET" }
  );
}

export function logActivity(
  payload: ActivityLogPayload
): Promise<DailyActivityDay> {
  return apiFetch<DailyActivityDay>("/api/activity/log", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateStepGoal(
  daily_step_goal: number
): Promise<{ daily_step_goal: number }> {
  return apiFetch<{ daily_step_goal: number }>("/api/activity/goal", {
    method: "PUT",
    body: JSON.stringify({ daily_step_goal }),
  });
}

export function getActivitySyncConfig(): Promise<ActivitySyncConfig> {
  return apiFetch<ActivitySyncConfig>("/api/activity/sync-config", {
    method: "GET",
  });
}

export function rotateActivitySyncToken(): Promise<{ sync_token: string }> {
  return apiFetch<{ sync_token: string }>("/api/activity/sync-token/rotate", {
    method: "POST",
  });
}

export async function sendTestWebhookSync(
  token: string,
  source: "apple_health" | "android_sync" = "apple_health",
  activityDate?: string
): Promise<ActivityWebhookResult> {
  const apiBaseUrl = resolveApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/activity/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sync-Token": token,
      },
      body: JSON.stringify({
        steps: 0,
        source,
        activity_date: activityDate,
        dry_run: true,
      }),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      `Unable to reach VANTYX API at ${apiBaseUrl}. Ensure the backend server is running.`
    );
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      extractErrorDetail(parsed, `Webhook sync failed with status ${response.status}`)
    );
  }

  return parsed as ActivityWebhookResult;
}
