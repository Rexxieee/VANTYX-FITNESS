from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Sex = Literal["male", "female"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active", "very_active"]
Goal = Literal["cut", "lean_bulk", "recomp"]
StapleCategory = Literal["protein", "carb", "combo", "other"]
ProgressionStatus = Literal["calibrate", "increase_weight", "increase_reps"]
MealSource = Literal["vision", "text", "staple"]
MealConfidence = Literal["high", "medium", "low"]
PoseTag = Literal["front", "side", "back", "other"]
CoachRole = Literal["user", "assistant"]
ActivitySource = Literal["live_sensor", "manual", "apple_health", "android_sync"]
ReminderCategory = Literal["gym", "weigh_in", "protein", "weekly_checkin"]


class ProfileUpsertRequest(BaseModel):
    full_name: str | None = None
    weight_kg: float = Field(..., gt=0, le=500)
    height_cm: float = Field(..., gt=0, le=300)
    age: int = Field(..., gt=0, lt=130)
    sex: Sex
    activity_level: ActivityLevel
    goal: Goal = "recomp"
    gym_days_per_week: int | None = Field(default=None, ge=1, le=7)


class MacroPreviewResponse(BaseModel):
    bmr: int
    tdee: int
    target_kcal: int
    target_protein_g: int
    target_carbs_g: int
    target_fat_g: int


class ProfileResponse(BaseModel):
    id: str
    full_name: str | None = None
    weight_kg: float | None = None
    height_cm: float | None = None
    age: int | None = None
    sex: Sex | None = None
    activity_level: ActivityLevel | None = None
    goal: Goal
    gym_days_per_week: int | None = None
    target_kcal: int | None = None
    target_protein_g: int | None = None
    target_carbs_g: int | None = None
    target_fat_g: int | None = None
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StapleFoodCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    category: StapleCategory
    serving_label: str = Field(..., min_length=1, max_length=200)
    kcal: int = Field(..., ge=0, le=20000)
    protein_g: float = Field(..., ge=0, le=5000)
    carbs_g: float = Field(..., ge=0, le=5000)
    fat_g: float = Field(..., ge=0, le=5000)
    notes: str | None = None
    is_favorite: bool = False


class StapleFoodResponse(BaseModel):
    id: str
    user_id: str | None = None
    name: str
    category: StapleCategory
    serving_label: str
    kcal: int
    protein_g: float
    carbs_g: float
    fat_g: float
    notes: str | None = None
    is_favorite: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# WORKOUTS — TEMPLATES, TARGETS, SESSIONS & SETS
# ============================================================================


class ExerciseTemplate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    muscle_group: str = Field(..., min_length=1, max_length=60)
    target_sets: int = Field(..., ge=1, le=12)
    min_reps: int = Field(..., ge=1, le=50)
    max_reps: int = Field(..., ge=1, le=50)
    rest_sec: int = Field(..., ge=15, le=600)
    is_lower_body: bool = False


class WorkoutTemplateResponse(BaseModel):
    id: str
    user_id: str
    day_name: str
    day_order: int
    is_active: bool
    exercises: list[ExerciseTemplate]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class GenerateSplitRequest(BaseModel):
    gym_days_per_week: int = Field(..., ge=1, le=7)
    goal: Goal = "recomp"
    equipment: str = Field(default="Commercial Gym", min_length=1, max_length=100)
    experience_level: str = Field(default="Intermediate", min_length=1, max_length=50)
    focus_notes: str | None = Field(default=None, max_length=500)


class GenerateSplitResponse(BaseModel):
    templates: list[WorkoutTemplateResponse]
    used_fallback: bool


class PreviousSetSummary(BaseModel):
    set_number: int
    weight_kg: float
    reps: int
    rpe: float | None = None
    est_1rm: float | None = None


class ProgressionTarget(BaseModel):
    status: ProgressionStatus
    target_weight_kg: float | None = None
    target_reps: int
    guidance: str


class ExerciseTargetResponse(BaseModel):
    exercise: ExerciseTemplate
    previous_sets: list[PreviousSetSummary]
    target: ProgressionTarget
    current_pr_1rm: float | None = None


class WorkoutSessionCreateRequest(BaseModel):
    template_id: str | None = None
    day_name: str = Field(..., min_length=1, max_length=120)
    session_date: date | None = None


class WorkoutSetCreateRequest(BaseModel):
    exercise_name: str = Field(..., min_length=1, max_length=120)
    set_number: int = Field(..., ge=1)
    weight_kg: float = Field(..., ge=0, le=1000)
    reps: int = Field(..., ge=1, le=200)
    rpe: float | None = Field(default=None, ge=1.0, le=10.0)


class WorkoutSetResponse(BaseModel):
    id: str
    user_id: str
    session_id: str
    exercise_name: str
    set_number: int
    weight_kg: float
    reps: int
    rpe: float | None = None
    est_1rm: float | None = None
    is_pr: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WorkoutSessionResponse(BaseModel):
    id: str
    user_id: str
    template_id: str | None = None
    session_date: date
    day_name: str
    duration_min: int | None = None
    total_volume_kg: float
    notes: str | None = None
    completed: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ActiveWorkoutSessionResponse(WorkoutSessionResponse):
    sets: list[WorkoutSetResponse] = Field(default_factory=list)


class CompleteSessionRequest(BaseModel):
    duration_min: int | None = Field(default=None, ge=0, le=1440)
    notes: str | None = Field(default=None, max_length=1000)


class CompleteSessionResponse(BaseModel):
    session: WorkoutSessionResponse
    total_sets: int
    prs_hit: int


class WorkoutHistoryItemResponse(WorkoutSessionResponse):
    total_sets: int
    prs_hit: int


# ============================================================================
# DIET — AI MEAL ANALYSIS, MEAL LOGS & DAILY SUMMARY
# ============================================================================


class MealAnalysisResponse(BaseModel):
    meal_name: str
    kcal: int
    protein_g: float
    carbs_g: float
    fat_g: float
    confidence: MealConfidence
    ai_notes: str
    photo_path: str | None = None
    photo_preview_url: str | None = None
    source: Literal["vision", "text"]


class MealPhotoCleanupRequest(BaseModel):
    photo_path: str = Field(..., min_length=1, max_length=500)


class MealLogCreateRequest(BaseModel):
    logged_date: date | None = None
    meal_name: str = Field(..., min_length=1, max_length=200)
    kcal: int = Field(..., ge=0, le=10000)
    protein_g: float = Field(..., ge=0, le=1000)
    carbs_g: float = Field(..., ge=0, le=2000)
    fat_g: float = Field(..., ge=0, le=1000)
    photo_path: str | None = None
    source: MealSource
    ai_notes: str | None = None


class MealLogResponse(BaseModel):
    id: str
    user_id: str
    logged_date: date
    meal_name: str
    kcal: int
    protein_g: float
    carbs_g: float
    fat_g: float
    photo_path: str | None = None
    photo_url: str | None = None
    source: MealSource
    ai_notes: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DailyMacroTotals(BaseModel):
    kcal: int
    protein_g: float
    carbs_g: float
    fat_g: float


class DailyDietSummaryResponse(BaseModel):
    date: date
    totals: DailyMacroTotals
    targets: DailyMacroTotals
    remaining: DailyMacroTotals
    delta: DailyMacroTotals
    meals: list[MealLogResponse]


MealPlanMode = Literal["full_day", "eat_next"]


class MealPlanRequest(BaseModel):
    mode: MealPlanMode = "full_day"
    preferences: str | None = Field(default=None, max_length=500)
    target_date: str | None = None


class MealPlanEntry(BaseModel):
    id: str
    slot: str
    name: str
    timing: str
    portions: str
    calories: int
    protein_g: float
    carbs_g: float
    fat_g: float
    why_it_helps: str


class GroceryListItem(BaseModel):
    item: str
    quantity: str
    category: str


class MealPlanResponse(BaseModel):
    mode: MealPlanMode
    goal_label: str
    target_calories: int
    target_protein_g: float
    remaining_calories: int
    remaining_protein_g: float
    water_target_liters: float
    coach_tip: str
    meals: list[MealPlanEntry]
    fruits: list[MealPlanEntry]
    snacks: list[MealPlanEntry]
    grocery_list: list[GroceryListItem]


# ============================================================================
# PROGRESS — WEIGH-INS, STRENGTH ANALYTICS & PRIVATE PHOTOS
# ============================================================================


class WeighInCreateRequest(BaseModel):
    weight_kg: float = Field(..., gt=0, le=500)
    weigh_date: date | None = None


class WeighInPoint(BaseModel):
    id: str
    weigh_date: date
    weight_kg: float
    rolling_avg_7d: float


class WeighInSummaryResponse(BaseModel):
    points: list[WeighInPoint]
    latest_weight_kg: float | None = None
    current_7d_avg_kg: float | None = None
    prev_7d_avg_kg: float | None = None
    weekly_delta_kg: float | None = None


class WeighInRowResponse(BaseModel):
    id: str
    user_id: str
    weigh_date: date
    weight_kg: float
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WeighInLogResponse(BaseModel):
    weighin: WeighInRowResponse
    summary: WeighInSummaryResponse


class StrengthHistoryPoint(BaseModel):
    session_date: date
    peak_1rm: float
    top_weight_kg: float
    session_volume_kg: float


class ExerciseStrengthProgress(BaseModel):
    exercise_name: str
    best_1rm: float
    best_set_weight_kg: float
    best_set_reps: int
    total_sets: int
    session_count: int
    history: list[StrengthHistoryPoint]


class StrengthProgressResponse(BaseModel):
    exercises: list[ExerciseStrengthProgress]
    total_prs: int
    total_sessions_with_sets: int


class ProgressPhotoResponse(BaseModel):
    id: str
    user_id: str
    photo_date: date
    pose_tag: PoseTag
    storage_path: str
    photo_url: str | None = None
    weight_kg_snapshot: float | None = None
    notes: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# COACH — CONVERSATIONAL CHAT & WEEKLY CHECK-INS
# ============================================================================


class CoachMessageResponse(BaseModel):
    id: str
    user_id: str
    role: CoachRole
    content: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CoachChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)


class CoachChatResponse(BaseModel):
    user_message: CoachMessageResponse
    assistant_message: CoachMessageResponse


class WeeklyCheckinResponse(BaseModel):
    id: str
    user_id: str
    week_start_date: date
    avg_weight_kg: float | None = None
    prev_avg_weight_kg: float | None = None
    workouts_completed: int
    workouts_planned: int
    protein_adherence_pct: float | None = None
    recommended_kcal_delta: int
    applied: bool
    ai_report: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ApplyCheckinResponse(BaseModel):
    checkin: WeeklyCheckinResponse
    profile: ProfileResponse


# ============================================================================
# ACTIVITY — LIVE STEP TRACKING & HEALTH WEBHOOK SYNC
# ============================================================================


class DailyActivityResponse(BaseModel):
    id: str | None = None
    user_id: str | None = None
    activity_date: date
    steps: int
    distance_km: float
    active_kcal: int
    active_minutes: int
    source: ActivitySource
    updated_at: datetime | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class ActivitySummaryResponse(BaseModel):
    today: DailyActivityResponse
    daily_step_goal: int
    avg_7d_steps: int
    streak_days: int
    history: list[DailyActivityResponse]


class ActivityLogRequest(BaseModel):
    steps: int = Field(..., ge=0, le=200000)
    distance_km: float | None = Field(default=None, ge=0, le=500)
    active_kcal: int | None = Field(default=None, ge=0, le=20000)
    active_minutes: int | None = Field(default=None, ge=0, le=1440)
    mode: Literal["add", "set"] = "add"
    source: Literal["live_sensor", "manual"] = "live_sensor"
    activity_date: date | None = None


class StepGoalUpdateRequest(BaseModel):
    daily_step_goal: int = Field(..., ge=1000, le=50000)


class StepGoalResponse(BaseModel):
    daily_step_goal: int


class ActivitySyncConfigResponse(BaseModel):
    sync_token: str
    daily_step_goal: int


class ActivitySyncTokenRotateResponse(BaseModel):
    sync_token: str


class ActivityWebhookRequest(BaseModel):
    steps: int = Field(..., ge=0, le=200000)
    distance_km: float | None = Field(default=None, ge=0, le=500)
    active_kcal: int | None = Field(default=None, ge=0, le=20000)
    active_minutes: int | None = Field(default=None, ge=0, le=1440)
    source: Literal["apple_health", "android_sync"] = "apple_health"
    activity_date: date | None = None
    force_set: bool = False
    dry_run: bool = False


class ActivityWebhookResponse(BaseModel):
    status: Literal["synced"] = "synced"
    activity_date: date
    steps: int
    distance_km: float
    active_kcal: int
    source: ActivitySource


# ============================================================================
# REMINDERS — CONDITIONAL "HAVEN'T STARTED YET" STATUS
# ============================================================================


class PendingReminderItem(BaseModel):
    key: ReminderCategory
    title: str
    description: str
    route: str
    cta_label: str


class ReminderStatusResponse(BaseModel):
    date: date
    gym_started: bool
    weigh_in_logged: bool
    protein_on_track: bool
    weekly_checkin_done: bool
    weekly_checkin_due: bool
    protein_logged_g: float
    protein_target_g: int
    meals_logged_count: int
    pending_items: list[PendingReminderItem]
