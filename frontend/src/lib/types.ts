export type Sex = "male" | "female";

export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very_active";

export type Goal = "cut" | "lean_bulk" | "recomp";

export type StapleCategory = "protein" | "carb" | "combo" | "other";

export type ProgressionStatus = "calibrate" | "increase_weight" | "increase_reps";

export type MealSource = "vision" | "text" | "staple";

export type MealConfidence = "high" | "medium" | "low";

export type PoseTag = "front" | "side" | "back" | "other";

export type CoachRole = "user" | "assistant";

export type ActivitySource =
  | "live_sensor"
  | "manual"
  | "apple_health"
  | "android_sync";

export interface Profile {
  id: string;
  full_name: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  age: number | null;
  sex: Sex | null;
  activity_level: ActivityLevel | null;
  goal: Goal;
  gym_days_per_week: number | null;
  target_kcal: number | null;
  target_protein_g: number | null;
  target_carbs_g: number | null;
  target_fat_g: number | null;
  updated_at: string;
}

export interface ProfileUpsertPayload {
  full_name?: string | null;
  weight_kg: number;
  height_cm: number;
  age: number;
  sex: Sex;
  activity_level: ActivityLevel;
  goal: Goal;
  gym_days_per_week?: number | null;
}

export interface StapleFood {
  id: string;
  user_id: string | null;
  name: string;
  category: StapleCategory;
  serving_label: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  notes: string | null;
  is_favorite: boolean;
  created_at: string;
}

export interface StapleFoodCreatePayload {
  name: string;
  category: StapleCategory;
  serving_label: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  notes?: string | null;
  is_favorite?: boolean;
}

export interface ExerciseTemplate {
  name: string;
  muscle_group: string;
  target_sets: number;
  min_reps: number;
  max_reps: number;
  rest_sec: number;
  is_lower_body: boolean;
}

export interface WorkoutTemplate {
  id: string;
  user_id: string;
  day_name: string;
  day_order: number;
  is_active: boolean;
  exercises: ExerciseTemplate[];
  created_at: string;
}

export interface GenerateSplitPayload {
  gym_days_per_week: number;
  goal: Goal;
  equipment: string;
  experience_level: string;
  focus_notes?: string | null;
}

export interface GenerateSplitResult {
  templates: WorkoutTemplate[];
  used_fallback: boolean;
}

export interface PreviousSetSummary {
  set_number: number;
  weight_kg: number;
  reps: number;
  rpe: number | null;
  est_1rm: number | null;
}

export interface ProgressionTarget {
  status: ProgressionStatus;
  target_weight_kg: number | null;
  target_reps: number;
  guidance: string;
}

export interface ExerciseTarget {
  exercise: ExerciseTemplate;
  previous_sets: PreviousSetSummary[];
  target: ProgressionTarget;
  current_pr_1rm: number | null;
}

export interface WorkoutSet {
  id: string;
  user_id: string;
  session_id: string;
  exercise_name: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  rpe: number | null;
  est_1rm: number | null;
  is_pr: boolean;
  created_at: string;
}

export interface WorkoutSession {
  id: string;
  user_id: string;
  template_id: string | null;
  session_date: string;
  day_name: string;
  duration_min: number | null;
  total_volume_kg: number;
  notes: string | null;
  completed: boolean;
  created_at: string;
}

export interface ActiveWorkoutSession extends WorkoutSession {
  sets: WorkoutSet[];
}

export interface StartSessionPayload {
  template_id?: string | null;
  day_name: string;
  session_date?: string;
}

export interface LogSetPayload {
  exercise_name: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  rpe?: number | null;
}

export interface CompleteSessionPayload {
  duration_min?: number | null;
  notes?: string | null;
}

export interface SessionSummary {
  session: WorkoutSession;
  total_sets: number;
  prs_hit: number;
}

export interface WorkoutHistoryItem extends WorkoutSession {
  total_sets: number;
  prs_hit: number;
}

export interface MealAnalysisPreview {
  meal_name: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  confidence: MealConfidence;
  ai_notes: string;
  photo_path: string | null;
  photo_preview_url: string | null;
  source: "vision" | "text";
}

export interface MealLog {
  id: string;
  user_id: string;
  logged_date: string;
  meal_name: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  photo_path: string | null;
  photo_url: string | null;
  source: MealSource;
  ai_notes: string | null;
  created_at: string;
}

export interface MealLogCreatePayload {
  logged_date?: string | null;
  meal_name: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  photo_path?: string | null;
  source: MealSource;
  ai_notes?: string | null;
}

export interface DailyMacroTotals {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface DailyDietSummary {
  date: string;
  totals: DailyMacroTotals;
  targets: DailyMacroTotals;
  remaining: DailyMacroTotals;
  delta: DailyMacroTotals;
  meals: MealLog[];
}

export type MealPlanMode = "full_day" | "eat_next";

export interface MealPlanRequest {
  mode?: MealPlanMode;
  preferences?: string | null;
  target_date?: string | null;
}

export interface MealPlanEntry {
  id: string;
  slot: string;
  name: string;
  timing: string;
  portions: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  why_it_helps: string;
}

export interface GroceryListItem {
  item: string;
  quantity: string;
  category: string;
}

export interface MealPlanResponse {
  mode: MealPlanMode;
  goal_label: string;
  target_calories: number;
  target_protein_g: number;
  remaining_calories: number;
  remaining_protein_g: number;
  water_target_liters: number;
  coach_tip: string;
  meals: MealPlanEntry[];
  fruits: MealPlanEntry[];
  snacks: MealPlanEntry[];
  grocery_list: GroceryListItem[];
}

export interface WeighInPoint {
  id: string;
  weigh_date: string;
  weight_kg: number;
  rolling_avg_7d: number;
}

export interface WeighInSummary {
  points: WeighInPoint[];
  latest_weight_kg: number | null;
  current_7d_avg_kg: number | null;
  prev_7d_avg_kg: number | null;
  weekly_delta_kg: number | null;
}

export interface WeighInRow {
  id: string;
  user_id: string;
  weigh_date: string;
  weight_kg: number;
  created_at: string;
}

export interface WeighInLogResult {
  weighin: WeighInRow;
  summary: WeighInSummary;
}

export interface StrengthHistoryPoint {
  session_date: string;
  peak_1rm: number;
  top_weight_kg: number;
  session_volume_kg: number;
}

export interface ExerciseStrengthProgress {
  exercise_name: string;
  best_1rm: number;
  best_set_weight_kg: number;
  best_set_reps: number;
  total_sets: number;
  session_count: number;
  history: StrengthHistoryPoint[];
}

export interface StrengthProgressResponse {
  exercises: ExerciseStrengthProgress[];
  total_prs: number;
  total_sessions_with_sets: number;
}

export interface ProgressPhoto {
  id: string;
  user_id: string;
  photo_date: string;
  pose_tag: PoseTag;
  storage_path: string;
  photo_url: string | null;
  weight_kg_snapshot: number | null;
  notes: string | null;
  created_at: string;
}

export interface CoachMessage {
  id: string;
  user_id: string;
  role: CoachRole;
  content: string;
  created_at: string;
}

export interface CoachChatResult {
  user_message: CoachMessage;
  assistant_message: CoachMessage;
}

export interface WeeklyCheckin {
  id: string;
  user_id: string;
  week_start_date: string;
  avg_weight_kg: number | null;
  prev_avg_weight_kg: number | null;
  workouts_completed: number;
  workouts_planned: number;
  protein_adherence_pct: number | null;
  recommended_kcal_delta: number;
  applied: boolean;
  ai_report: string | null;
  created_at: string;
}

export interface ApplyCheckinResult {
  checkin: WeeklyCheckin;
  profile: Profile;
}

export interface DailyActivityDay {
  id?: string | null;
  user_id?: string | null;
  activity_date: string;
  steps: number;
  distance_km: number;
  active_kcal: number;
  active_minutes: number;
  source: ActivitySource;
  updated_at?: string | null;
  created_at?: string | null;
}

export interface ActivitySummary {
  today: DailyActivityDay;
  daily_step_goal: number;
  avg_7d_steps: number;
  streak_days: number;
  history: DailyActivityDay[];
}

export interface ActivityLogPayload {
  steps: number;
  distance_km?: number;
  active_kcal?: number;
  active_minutes?: number;
  mode?: "add" | "set";
  source?: "live_sensor" | "manual";
  activity_date?: string;
}

export interface ActivitySyncConfig {
  sync_token: string;
  daily_step_goal: number;
}

export interface ActivityWebhookResult {
  status: "synced";
  activity_date: string;
  steps: number;
  distance_km: number;
  active_kcal: number;
  source: ActivitySource;
}

export type ReminderCategory =
  | "gym"
  | "weigh_in"
  | "protein"
  | "weekly_checkin";

export interface PendingReminderItem {
  key: ReminderCategory;
  title: string;
  description: string;
  route: string;
  cta_label: string;
}

export interface ReminderStatus {
  date: string;
  gym_started: boolean;
  weigh_in_logged: boolean;
  protein_on_track: boolean;
  weekly_checkin_done: boolean;
  weekly_checkin_due: boolean;
  protein_logged_g: number;
  protein_target_g: number;
  meals_logged_count: number;
  pending_items: PendingReminderItem[];
}
