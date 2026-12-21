import json
import logging
from typing import Any, Literal

import httpx
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

GEMINI_TIMEOUT_SECONDS = 70
GEMINI_TIMEOUT_MS = GEMINI_TIMEOUT_SECONDS * 1000
FALLBACK_ELIGIBLE_STATUS_CODES = frozenset({404, 429, 500, 503, 504})

_genai_client: genai.Client | None = None


class _GeneratedExercise(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    muscle_group: str = Field(..., min_length=1, max_length=60)
    target_sets: int = Field(..., ge=1, le=8)
    min_reps: int = Field(..., ge=1, le=30)
    max_reps: int = Field(..., ge=1, le=30)
    rest_sec: int = Field(..., ge=30, le=300)
    is_lower_body: bool


class _GeneratedDayTemplate(BaseModel):
    day_name: str = Field(..., min_length=1, max_length=100)
    day_order: int = Field(..., ge=0)
    exercises: list[_GeneratedExercise] = Field(..., min_length=4, max_length=8)


class _GeneratedSplitResponse(BaseModel):
    days: list[_GeneratedDayTemplate] = Field(..., min_length=1, max_length=7)


class _MealAnalysisSchema(BaseModel):
    meal_name: str = Field(..., min_length=1, max_length=160)
    kcal: int = Field(..., ge=0, le=5000)
    protein_g: float = Field(..., ge=0, le=400)
    carbs_g: float = Field(..., ge=0, le=800)
    fat_g: float = Field(..., ge=0, le=300)
    confidence: Literal["high", "medium", "low"]
    ai_notes: str = Field(..., min_length=1, max_length=400)


GroceryCategory = Literal[
    "Proteins",
    "Carbs & Staples",
    "Fruits & Hydration",
    "Extras",
]


class _GeneratedMealPlanEntry(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    slot: str = Field(..., min_length=1, max_length=40)
    name: str = Field(..., min_length=1, max_length=160)
    timing: str = Field(..., min_length=1, max_length=60)
    portions: str = Field(..., min_length=1, max_length=240)
    calories: int = Field(..., ge=0, le=5000)
    protein_g: float = Field(..., ge=0, le=300)
    carbs_g: float = Field(..., ge=0, le=600)
    fat_g: float = Field(..., ge=0, le=200)
    why_it_helps: str = Field(..., min_length=1, max_length=320)


class _GeneratedGroceryListItem(BaseModel):
    item: str = Field(..., min_length=1, max_length=120)
    quantity: str = Field(..., min_length=1, max_length=120)
    category: GroceryCategory


class _GeneratedMealPlanSchema(BaseModel):
    mode: Literal["full_day", "eat_next"]
    goal_label: str = Field(..., min_length=1, max_length=80)
    target_calories: int = Field(..., ge=0)
    target_protein_g: float = Field(..., ge=0)
    remaining_calories: int = Field(..., ge=0)
    remaining_protein_g: float = Field(..., ge=0)
    water_target_liters: float = Field(..., ge=1.0, le=10.0)
    coach_tip: str = Field(..., min_length=1, max_length=500)
    meals: list[_GeneratedMealPlanEntry]
    fruits: list[_GeneratedMealPlanEntry]
    snacks: list[_GeneratedMealPlanEntry]
    grocery_list: list[_GeneratedGroceryListItem]


class MealAnalysisError(Exception):
    """Raised when Gemini meal analysis is unavailable or fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class MealPlanError(Exception):
    """Raised when Gemini meal plan generation is unavailable or fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class CoachAIError(Exception):
    """Raised when Gemini conversational coaching is unavailable or fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


COACH_CHAT_SYSTEM_INSTRUCTION = (
    "You are VANTYX, a sharp, direct, evidence-based personal strength and nutrition coach.\n"
    "Rules:\n"
    "1. Ground every recommendation strictly in the athlete's live 14-day JSON context snapshot provided below. "
    "NEVER invent lifts, weights, PRs, weigh-ins, or meals that do not appear in the JSON.\n"
    "2. Keep answers concise, actionable, and practical—use short paragraphs or tight bullet points.\n"
    "3. When suggesting diet or macro adjustments, prioritize affordable Nigerian staple foods the athlete actually eats: "
    "boiled/fried eggs, stewed beef, white rice & Nigerian tomato stew, boiled vs fried plantain (dodo), beans/moi-moi, "
    "mackerel/Titus fish, and chicken. Call out practical swaps (e.g., swapping fried plantain or reducing stew oil to "
    "control calories, or adding 2 boiled eggs or extra stewed beef to close a protein gap).\n"
    "4. If ponmo comes up, remind the athlete it is mostly collagen (incomplete amino acid profile) and should complement, "
    "not replace, complete proteins."
)

WEEKLY_REPORT_SYSTEM_INSTRUCTION = (
    "You are VANTYX, a sharp, evidence-based strength and physique coach writing a weekly check-in audit.\n"
    "Write a crisp, structured 3-part coaching report using these exact markdown headings:\n"
    "### 1) Scorecard Verdict\n"
    "### 2) Training & Nutrition Wins/Gaps\n"
    "### 3) Next Week's Action Plan\n"
    "CRITICAL RULES:\n"
    "- Use ONLY the deterministic numbers provided in the metrics and context JSON.\n"
    "- NEVER contradict the deterministic recommended_kcal_delta or adjustment_reason. Explain and reinforce it.\n"
    "- Keep the entire report tight (under 240 words), practical, and tailored to Nigerian gym staples when discussing nutrition."
)


MEAL_ANALYZER_SYSTEM_INSTRUCTION = (
    "You are VANTYX's sports nutrition analyst specializing in practical meal macro estimation, "
    "with deep culinary expertise in West African and Nigerian meals as well as gym staples.\n"
    "Calibration rules:\n"
    "1. Account realistically for vegetable and palm oil density in Nigerian tomato stew "
    "(typically ~120-160 kcal per serving spoon, largely fat), jollof rice, fried rice, soups "
    "(egusi, efo riro, ogbono, okra), and fried plantain (dodo) versus boiled plantain.\n"
    "2. Clearly differentiate boiled eggs (~78 kcal each) vs fried eggs (oil absorbed), lean vs "
    "stewed beef cuts, chicken (grilled vs fried), mackerel/Titus fish, beans/moi-moi, swallow "
    "(eba, amala, pounded yam, semo), suya, and boiled vs fried yam.\n"
    "3. Whenever ponmo (cow skin) is present in the meal or description, explicitly note in ai_notes "
    "that ponmo protein is primarily collagen (an incomplete amino acid profile).\n"
    "4. Keep kcal and macros internally consistent (kcal ~= protein_g*4 + carbs_g*4 + fat_g*9).\n"
    "5. Keep ai_notes crisp and concise: 1 to 2 short sentences explaining key portion and oil assumptions.\n"
    "6. Set confidence to 'high' when portions are clearly specified or visible, 'medium' when oil/portion "
    "depth must be estimated, and 'low' if the photo or text is ambiguous."
)

MEAL_PLAN_SYSTEM_INSTRUCTION = (
    "You are VANTYX's elite sports nutritionist building actionable daily meal, fruit, hydration, "
    "and grocery blueprints.\n"
    "Rules:\n"
    "1. Prioritize practical, accessible real-world Nigerian and everyday high-protein gym staples: "
    "boiled/scrambled eggs, grilled/baked chicken, lean stewed beef, grilled Titus/mackerel fish, "
    "white or jollof rice, honey beans/moi-moi, boiled/roasted plantain, boiled yam, oats, roasted "
    "groundnuts, plain/Greek yogurt, and low-fat/whole milk.\n"
    "2. Give clear, everyday portions (cups, boiled eggs, palm-sized cuts, pieces, wraps, slices, "
    "serving spoons) so the user knows exactly what to plate without guessing.\n"
    "3. ALWAYS include a dedicated `fruits` array featuring practical, affordable fruits such as "
    "banana, watermelon, orange, pawpaw, pineapple, apple, or cucumber with clear `timing` "
    "(e.g., 'Pre-Workout', 'Hydration', 'Digestion', 'Post-Workout', 'Morning') and concise "
    "`why_it_helps` micronutrient/performance benefits.\n"
    "4. Strictly honor every user preference, budget note, pantry item, and food exclusion "
    "(e.g., if the user says 'no fish', never include fish anywhere in meals, snacks, or grocery_list).\n"
    "5. Keep calories and macros internally consistent (calories ~= protein_g*4 + carbs_g*4 + fat_g*9) "
    "and ensure the combined blueprint closely hits the athlete's target (for full_day) or closes "
    "their exact remaining gap (for eat_next).\n"
    "6. Use unique, concise slug IDs on every MealPlanEntry (e.g., 'breakfast-1', 'lunch-1', "
    "'dinner-1', 'fruit-1', 'snack-1') and group grocery_list items strictly into one of: "
    "'Proteins', 'Carbs & Staples', 'Fruits & Hydration', or 'Extras'.\n"
    "7. Keep `why_it_helps` and `coach_tip` crisp, direct, and practical (1–2 short sentences max)."
)

GOAL_LABELS: dict[str, str] = {
    "lean_bulk": "Lean Bulk",
    "cut": "Fat Loss Cut",
    "recomp": "Body Recomp",
}


def _get_genai_client() -> genai.Client | None:
    """Lazily initialize the native Google GenAI client with generous request timeout."""
    global _genai_client
    api_key = settings.GEMINI_API_KEY.strip()
    if not api_key:
        return None
    if _genai_client is None:
        _genai_client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=GEMINI_TIMEOUT_MS),
        )
    return _genai_client


def _resolve_model_names() -> tuple[str, str]:
    """Return configured (primary_model, fallback_model) honoring GEMINI_MODEL_PRIMARY."""
    primary = (settings.GEMINI_MODEL_PRIMARY or "").strip() or "gemini-2.5-pro"
    fallback = (settings.GEMINI_MODEL_FALLBACK or "").strip()
    return primary, fallback


def _with_default_timeout(
    config: types.GenerateContentConfig | dict[str, Any] | None,
) -> types.GenerateContentConfig | dict[str, Any]:
    """Ensure every Gemini call configures a >=60s HTTP timeout."""
    timeout_options = types.HttpOptions(timeout=GEMINI_TIMEOUT_MS)
    if config is None:
        return types.GenerateContentConfig(http_options=timeout_options)
    if isinstance(config, dict):
        if config.get("http_options") is None:
            return {**config, "http_options": timeout_options}
        return config
    if getattr(config, "http_options", None) is None:
        return config.model_copy(update={"http_options": timeout_options})
    return config


def _extract_status_code(exc: Exception) -> int | None:
    """Extract an HTTP status code from a GenAI SDK or HTTP client exception if present."""
    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int) and not isinstance(val, bool):
            return val
        if isinstance(val, str) and val.isdigit():
            return int(val)
    return None


def _is_fallback_eligible_error(exc: Exception) -> bool:
    """Return True only for transient/quota/availability errors (429, 500, 503, 504, 404, timeout)."""
    if isinstance(exc, (TimeoutError, httpx.TimeoutException)):
        return True
    if "timeout" in type(exc).__name__.lower():
        return True
    status_code = _extract_status_code(exc)
    if status_code is not None:
        return status_code in FALLBACK_ELIGIBLE_STATUS_CODES
    return False


def generate_with_fallback(
    *,
    client: Any,
    feature: str,
    contents: Any,
    config: types.GenerateContentConfig | dict[str, Any] | None = None,
) -> Any:
    """Call Gemini primary model first and fall back to Flash only on transient/availability errors."""
    primary_model, fallback_model = _resolve_model_names()
    resolved_config = _with_default_timeout(config)

    used_model = primary_model
    used_fallback = False

    try:
        return client.models.generate_content(
            model=primary_model,
            contents=contents,
            config=resolved_config,
        )
    except Exception as exc:
        can_fallback = (
            bool(fallback_model)
            and fallback_model != primary_model
            and _is_fallback_eligible_error(exc)
        )
        if not can_fallback:
            raise

        logger.warning(
            "[VANTYX AI] feature=%s primary_model=%s failed (%s); retrying with fallback model=%s",
            feature,
            primary_model,
            type(exc).__name__,
            fallback_model,
        )
        used_model = fallback_model
        used_fallback = True
        return client.models.generate_content(
            model=fallback_model,
            contents=contents,
            config=resolved_config,
        )
    finally:
        logger.info(
            "[VANTYX AI] feature=%s model=%s fallback=%s",
            feature,
            used_model,
            used_fallback,
        )


def _ex(
    name: str,
    muscle_group: str,
    target_sets: int,
    min_reps: int,
    max_reps: int,
    rest_sec: int,
    is_lower_body: bool,
) -> dict[str, Any]:
    return {
        "name": name,
        "muscle_group": muscle_group,
        "target_sets": target_sets,
        "min_reps": min_reps,
        "max_reps": max_reps,
        "rest_sec": rest_sec,
        "is_lower_body": is_lower_body,
    }


def _adapt_exercise_for_equipment(
    exercise: dict[str, Any],
    equipment: str,
) -> dict[str, Any]:
    """Adapt standard gym exercise names when training with dumbbells or bodyweight."""
    eq = equipment.lower()
    if "commercial" in eq or "gym" in eq:
        return dict(exercise)

    item = dict(exercise)
    name = item["name"]

    if "bodyweight" in eq or "home" in eq:
        swaps = {
            "Barbell Back Squat": "Bulgarian Split Squat",
            "Front Squat": "Tempo Squat",
            "Romanian Deadlift": "Single-Leg Glute Bridge",
            "Conventional Deadlift": "Hip Hinge Good Morning",
            "Leg Press": "Walking Lunges",
            "Hack Squat": "Pistol Squat Progression",
            "Lying Leg Curl": "Nordic Hamstring Curl",
            "Seated Leg Curl": "Slider Hamstring Curl",
            "Leg Extension": "Sissy Squat",
            "Barbell Bench Press": "Weighted / Deficit Push-Up",
            "Incline Dumbbell Press": "Feet-Elevated Push-Up",
            "Dumbbell Flat Press": "Archer Push-Up",
            "Cable Fly": "Wide-Grip Tempo Push-Up",
            "Barbell Overhead Press": "Pike Push-Up",
            "Seated Dumbbell Shoulder Press": "Elevated Pike Push-Up",
            "Lat Pulldown": "Pull-Up",
            "Seated Cable Row": "Inverted Bodyweight Row",
            "Barbell Bent-Over Row": "Inverted Table Row",
            "Chest-Supported Row": "Towel Doorway Row",
            "Face Pull": "Prone Y-T-W Raises",
            "Dumbbell Lateral Raise": "Band / Bottle Lateral Raise",
            "Cable Triceps Pushdown": "Diamond Push-Up",
            "Overhead Triceps Extension": "Bench Triceps Dip",
            "EZ-Bar Curl": "Chin-Up (Underhand)",
            "Incline Dumbbell Curl": "Towel Isometric Curl",
            "Hammer Curl": "Commando Pull-Up",
            "Standing Calf Raise": "Single-Leg Step Calf Raise",
            "Seated Calf Raise": "Single-Leg Bent-Knee Calf Raise",
            "Hanging Leg Raise": "Lying Leg Raise",
            "Cable Crunch": "Hollow Body Hold Crunch",
        }
        item["name"] = swaps.get(name, name)
        return item

    if "dumbbell" in eq:
        swaps = {
            "Barbell Back Squat": "Dumbbell Goblet Squat",
            "Front Squat": "Dual Dumbbell Front Squat",
            "Conventional Deadlift": "Dumbbell Romanian Deadlift",
            "Leg Press": "Dumbbell Bulgarian Split Squat",
            "Hack Squat": "Heel-Elevated Dumbbell Squat",
            "Lying Leg Curl": "Dumbbell Hamstring Curl",
            "Seated Leg Curl": "Dumbbell Stiff-Leg Deadlift",
            "Leg Extension": "Dumbbell Reverse Lunge",
            "Barbell Bench Press": "Dumbbell Flat Bench Press",
            "Cable Fly": "Dumbbell Chest Fly",
            "Barbell Overhead Press": "Seated Dumbbell Overhead Press",
            "Lat Pulldown": "Dumbbell Pullover",
            "Seated Cable Row": "Single-Arm Dumbbell Row",
            "Barbell Bent-Over Row": "Chest-Supported Dumbbell Row",
            "Face Pull": "Dumbbell Rear Delt Fly",
            "Cable Triceps Pushdown": "Dumbbell Skull Crusher",
            "EZ-Bar Curl": "Alternating Dumbbell Curl",
            "Cable Crunch": "Weighted Decline Sit-Up",
        }
        item["name"] = swaps.get(name, name)
        return item

    return item


def build_fallback_split(
    gym_days_per_week: int,
    goal: str = "recomp",
    equipment: str = "Commercial Gym",
    experience_level: str = "Intermediate",
) -> list[dict[str, Any]]:
    """Deterministic progressive-overload split templates for 1–7 training days/week."""
    days = max(1, min(7, int(gym_days_per_week)))
    is_beginner = experience_level.lower() == "beginner"
    compound_sets = 3 if is_beginner else 4
    iso_sets = 2 if is_beginner else 3
    if goal == "cut" and not is_beginner:
        compound_sets = 3

    full_body_a = (
        "Full Body A",
        [
            _ex("Barbell Back Squat", "Quads", compound_sets, 6, 8, 150, True),
            _ex("Barbell Bench Press", "Chest", compound_sets, 6, 8, 150, False),
            _ex("Barbell Bent-Over Row", "Back", compound_sets, 8, 10, 120, False),
            _ex("Romanian Deadlift", "Hamstrings", 3, 8, 10, 120, True),
            _ex("Dumbbell Lateral Raise", "Shoulders", iso_sets, 12, 15, 60, False),
            _ex("EZ-Bar Curl", "Biceps", iso_sets, 10, 12, 60, False),
        ],
    )
    full_body_b = (
        "Full Body B",
        [
            _ex("Conventional Deadlift", "Posterior Chain", 3, 5, 6, 180, True),
            _ex("Barbell Overhead Press", "Shoulders", compound_sets, 6, 8, 150, False),
            _ex("Lat Pulldown", "Back", compound_sets, 8, 12, 120, False),
            _ex("Incline Dumbbell Press", "Chest", 3, 8, 12, 120, False),
            _ex("Leg Extension", "Quads", iso_sets, 12, 15, 75, True),
            _ex("Cable Triceps Pushdown", "Triceps", iso_sets, 10, 15, 60, False),
        ],
    )
    full_body_c = (
        "Full Body C",
        [
            _ex("Leg Press", "Quads", compound_sets, 8, 12, 150, True),
            _ex("Dumbbell Flat Press", "Chest", 3, 8, 10, 120, False),
            _ex("Seated Cable Row", "Back", 3, 8, 12, 120, False),
            _ex("Lying Leg Curl", "Hamstrings", 3, 10, 12, 90, True),
            _ex("Face Pull", "Rear Delts", iso_sets, 12, 15, 60, False),
            _ex("Standing Calf Raise", "Calves", iso_sets, 12, 15, 60, True),
        ],
    )

    upper_a = (
        "Upper Body A",
        [
            _ex("Barbell Bench Press", "Chest", compound_sets, 6, 8, 150, False),
            _ex("Barbell Bent-Over Row", "Back", compound_sets, 6, 10, 150, False),
            _ex("Seated Dumbbell Shoulder Press", "Shoulders", 3, 8, 10, 120, False),
            _ex("Lat Pulldown", "Back", 3, 8, 12, 90, False),
            _ex("Dumbbell Lateral Raise", "Shoulders", iso_sets, 12, 15, 60, False),
            _ex("Cable Triceps Pushdown", "Triceps", iso_sets, 10, 14, 60, False),
        ],
    )
    lower_a = (
        "Lower Body A",
        [
            _ex("Barbell Back Squat", "Quads", compound_sets, 6, 8, 180, True),
            _ex("Romanian Deadlift", "Hamstrings", compound_sets, 8, 10, 150, True),
            _ex("Leg Press", "Quads", 3, 10, 12, 120, True),
            _ex("Lying Leg Curl", "Hamstrings", iso_sets, 10, 12, 90, True),
            _ex("Standing Calf Raise", "Calves", iso_sets, 12, 15, 60, True),
            _ex("Hanging Leg Raise", "Core", iso_sets, 10, 15, 60, False),
        ],
    )
    upper_b = (
        "Upper Body B",
        [
            _ex("Incline Dumbbell Press", "Chest", compound_sets, 8, 10, 120, False),
            _ex("Seated Cable Row", "Back", compound_sets, 8, 12, 120, False),
            _ex("Barbell Overhead Press", "Shoulders", 3, 6, 8, 150, False),
            _ex("Chest-Supported Row", "Back", 3, 10, 12, 90, False),
            _ex("Cable Fly", "Chest", iso_sets, 12, 15, 60, False),
            _ex("Incline Dumbbell Curl", "Biceps", iso_sets, 10, 12, 60, False),
        ],
    )
    lower_b = (
        "Lower Body B",
        [
            _ex("Conventional Deadlift", "Posterior Chain", 3, 5, 6, 180, True),
            _ex("Hack Squat", "Quads", compound_sets, 8, 10, 150, True),
            _ex("Bulgarian Split Squat", "Quads & Glutes", 3, 8, 10, 120, True),
            _ex("Seated Leg Curl", "Hamstrings", iso_sets, 10, 14, 90, True),
            _ex("Leg Extension", "Quads", iso_sets, 12, 15, 75, True),
            _ex("Seated Calf Raise", "Calves", iso_sets, 12, 15, 60, True),
        ],
    )

    push_a = (
        "Push A",
        [
            _ex("Barbell Bench Press", "Chest", compound_sets, 6, 8, 150, False),
            _ex("Seated Dumbbell Shoulder Press", "Shoulders", 3, 8, 10, 120, False),
            _ex("Incline Dumbbell Press", "Chest", 3, 8, 12, 120, False),
            _ex("Dumbbell Lateral Raise", "Shoulders", iso_sets, 12, 15, 60, False),
            _ex("Cable Fly", "Chest", iso_sets, 12, 15, 60, False),
            _ex("Cable Triceps Pushdown", "Triceps", iso_sets, 10, 14, 60, False),
        ],
    )
    pull_a = (
        "Pull A",
        [
            _ex("Barbell Bent-Over Row", "Back", compound_sets, 6, 8, 150, False),
            _ex("Lat Pulldown", "Back", compound_sets, 8, 12, 120, False),
            _ex("Seated Cable Row", "Back", 3, 10, 12, 90, False),
            _ex("Face Pull", "Rear Delts", iso_sets, 12, 15, 60, False),
            _ex("EZ-Bar Curl", "Biceps", iso_sets, 8, 12, 60, False),
            _ex("Hammer Curl", "Forearms & Biceps", iso_sets, 10, 12, 60, False),
        ],
    )
    legs_a = (
        "Legs A",
        [
            _ex("Barbell Back Squat", "Quads", compound_sets, 6, 8, 180, True),
            _ex("Romanian Deadlift", "Hamstrings", compound_sets, 8, 10, 150, True),
            _ex("Leg Press", "Quads", 3, 10, 12, 120, True),
            _ex("Lying Leg Curl", "Hamstrings", iso_sets, 10, 12, 90, True),
            _ex("Standing Calf Raise", "Calves", iso_sets, 12, 15, 60, True),
            _ex("Cable Crunch", "Core", iso_sets, 12, 15, 60, False),
        ],
    )
    push_b = (
        "Push B",
        [
            _ex("Barbell Overhead Press", "Shoulders", compound_sets, 6, 8, 150, False),
            _ex("Dumbbell Flat Press", "Chest", compound_sets, 8, 10, 120, False),
            _ex("Incline Dumbbell Press", "Chest", 3, 10, 12, 120, False),
            _ex("Dumbbell Lateral Raise", "Shoulders", iso_sets, 12, 15, 60, False),
            _ex("Overhead Triceps Extension", "Triceps", iso_sets, 10, 14, 60, False),
            _ex("Cable Triceps Pushdown", "Triceps", iso_sets, 12, 15, 60, False),
        ],
    )
    pull_b = (
        "Pull B",
        [
            _ex("Pull-Up", "Back", compound_sets, 6, 10, 150, False),
            _ex("Chest-Supported Row", "Back", compound_sets, 8, 10, 120, False),
            _ex("Lat Pulldown", "Back", 3, 10, 12, 90, False),
            _ex("Face Pull", "Rear Delts", iso_sets, 12, 15, 60, False),
            _ex("Incline Dumbbell Curl", "Biceps", iso_sets, 10, 12, 60, False),
            _ex("Hammer Curl", "Biceps", iso_sets, 10, 14, 60, False),
        ],
    )
    legs_b = (
        "Legs B",
        [
            _ex("Conventional Deadlift", "Posterior Chain", 3, 5, 6, 180, True),
            _ex("Front Squat", "Quads", compound_sets, 6, 8, 150, True),
            _ex("Bulgarian Split Squat", "Quads & Glutes", 3, 8, 10, 120, True),
            _ex("Seated Leg Curl", "Hamstrings", iso_sets, 10, 14, 90, True),
            _ex("Leg Extension", "Quads", iso_sets, 12, 15, 75, True),
            _ex("Seated Calf Raise", "Calves", iso_sets, 12, 15, 60, True),
        ],
    )
    arms_core = (
        "Arms, Delts & Core",
        [
            _ex("Dumbbell Lateral Raise", "Shoulders", 4, 12, 15, 60, False),
            _ex("EZ-Bar Curl", "Biceps", 3, 8, 12, 75, False),
            _ex("Overhead Triceps Extension", "Triceps", 3, 10, 12, 75, False),
            _ex("Hammer Curl", "Forearms & Biceps", 3, 10, 14, 60, False),
            _ex("Cable Triceps Pushdown", "Triceps", 3, 12, 15, 60, False),
            _ex("Hanging Leg Raise", "Core", 3, 10, 15, 60, False),
        ],
    )

    split_map: dict[int, list[tuple[str, list[dict[str, Any]]]]] = {
        1: [full_body_a],
        2: [full_body_a, full_body_b],
        3: [full_body_a, full_body_b, full_body_c],
        4: [upper_a, lower_a, upper_b, lower_b],
        5: [
            ("Push", push_a[1]),
            ("Pull", pull_a[1]),
            ("Legs", legs_a[1]),
            ("Upper Body", upper_b[1]),
            ("Lower Body", lower_b[1]),
        ],
        6: [push_a, pull_a, legs_a, push_b, pull_b, legs_b],
        7: [push_a, pull_a, legs_a, push_b, pull_b, legs_b, arms_core],
    }

    selected = split_map[days]
    templates: list[dict[str, Any]] = []
    for idx, (day_name, exercises) in enumerate(selected):
        adapted = [
            _adapt_exercise_for_equipment(ex, equipment) for ex in exercises
        ]
        templates.append(
            {
                "day_name": day_name,
                "day_order": idx,
                "exercises": adapted,
            }
        )
    return templates


def generate_workout_split(
    gym_days_per_week: int,
    goal: str,
    equipment: str,
    experience_level: str,
    focus_notes: str | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    """Generate a structured workout split using Gemini Pro (Flash/deterministic fallback)."""
    client = _get_genai_client()
    if client is None:
        logger.warning("GEMINI_API_KEY is empty — using deterministic fallback workout split.")
        return (
            build_fallback_split(
                gym_days_per_week=gym_days_per_week,
                goal=goal,
                equipment=equipment,
                experience_level=experience_level,
            ),
            True,
        )

    focus_line = f"- Focus / Constraints: {focus_notes.strip()}\n" if focus_notes and focus_notes.strip() else ""
    prompt = (
        "Design an optimal, balanced, double-progression strength and hypertrophy workout split.\n"
        f"- Training Days Per Week: {gym_days_per_week} (return EXACTLY {gym_days_per_week} days, day_order 0 to {gym_days_per_week - 1})\n"
        f"- Goal: {goal}\n"
        f"- Available Equipment: {equipment}\n"
        f"- Experience Level: {experience_level}\n"
        f"{focus_line}"
        "Strict programming rules:\n"
        "1. Include 5 to 6 exercises per day.\n"
        "2. Place heavy multi-joint compound lifts first with rest_sec between 120 and 180.\n"
        "3. Place isolation and accessory lifts last with rest_sec between 60 and 90.\n"
        "4. Use clear, standard exercise names (e.g., 'Barbell Bench Press', 'Romanian Deadlift') suitable for PR tracking.\n"
        "5. Ensure min_reps <= max_reps (e.g., 6–8 for compounds, 10–15 for isolations).\n"
        "6. Set is_lower_body = true ONLY for lower-body lifts (squats, deadlifts, RDLs, lunges, leg press, leg curls, leg extensions, hip thrusts, calves); false for upper-body and core lifts.\n"
    )

    try:
        response = generate_with_fallback(
            client=client,
            feature="workout_split",
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_GeneratedSplitResponse,
                temperature=0.4,
            ),
        )

        parsed: _GeneratedSplitResponse | None = None
        if getattr(response, "parsed", None) is not None:
            parsed = _GeneratedSplitResponse.model_validate(response.parsed)
        elif getattr(response, "text", None):
            parsed = _GeneratedSplitResponse.model_validate_json(response.text)

        if parsed is None or len(parsed.days) != gym_days_per_week:
            raise ValueError(
                f"Gemini returned invalid day count: expected {gym_days_per_week}, "
                f"got {len(parsed.days) if parsed else 0}"
            )

        templates: list[dict[str, Any]] = []
        for idx, day in enumerate(parsed.days):
            normalized_exercises: list[dict[str, Any]] = []
            for ex in day.exercises:
                min_r = min(ex.min_reps, ex.max_reps)
                max_r = max(ex.min_reps, ex.max_reps)
                normalized_exercises.append(
                    {
                        "name": ex.name.strip(),
                        "muscle_group": ex.muscle_group.strip(),
                        "target_sets": ex.target_sets,
                        "min_reps": min_r,
                        "max_reps": max_r,
                        "rest_sec": ex.rest_sec,
                        "is_lower_body": bool(ex.is_lower_body),
                    }
                )
            templates.append(
                {
                    "day_name": day.day_name.strip(),
                    "day_order": idx,
                    "exercises": normalized_exercises,
                }
            )

        return templates, False
    except Exception:
        logger.exception("Gemini split generation failed — falling back to deterministic split.")
        return (
            build_fallback_split(
                gym_days_per_week=gym_days_per_week,
                goal=goal,
                equipment=equipment,
                experience_level=experience_level,
            ),
            True,
        )


def analyze_meal(
    description: str | None = None,
    image_bytes: bytes | None = None,
    image_mime_type: str | None = None,
) -> dict[str, Any]:
    """Analyze a meal plate photo and/or text description into structured macro estimates."""
    cleaned_desc = description.strip() if description else ""
    if not cleaned_desc and not image_bytes:
        raise MealAnalysisError(
            "Provide a meal photo, a text description, or both.",
            status_code=400,
        )

    client = _get_genai_client()
    if client is None:
        logger.warning("GEMINI_API_KEY is empty — cannot run AI meal analyzer.")
        raise MealAnalysisError(
            "AI meal analyzer is unavailable (missing GEMINI_API_KEY). Log via staples or manual entry instead.",
            status_code=503,
        )

    contents: list[Any] = []
    if image_bytes and image_mime_type:
        contents.append(
            types.Part.from_bytes(data=image_bytes, mime_type=image_mime_type)
        )

    if cleaned_desc and image_bytes:
        prompt_text = (
            "Analyze this meal plate photo using the user's description to refine portions and ingredients.\n"
            f"User description: {cleaned_desc}\n"
            "Return the structured meal_name, kcal, protein_g, carbs_g, fat_g, confidence, and concise ai_notes."
        )
    elif image_bytes:
        prompt_text = (
            "Analyze this meal plate photo and estimate realistic total portions, cooking oil, and macros.\n"
            "Return the structured meal_name, kcal, protein_g, carbs_g, fat_g, confidence, and concise ai_notes."
        )
    else:
        prompt_text = (
            f"Analyze this meal description and estimate realistic total portions and macros:\n{cleaned_desc}\n"
            "Return the structured meal_name, kcal, protein_g, carbs_g, fat_g, confidence, and concise ai_notes."
        )

    contents.append(prompt_text)

    try:
        response = generate_with_fallback(
            client=client,
            feature="meal_vision",
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=MEAL_ANALYZER_SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                response_schema=_MealAnalysisSchema,
                temperature=0.2,
            ),
        )

        parsed: _MealAnalysisSchema | None = None
        if getattr(response, "parsed", None) is not None:
            parsed = _MealAnalysisSchema.model_validate(response.parsed)
        elif getattr(response, "text", None):
            parsed = _MealAnalysisSchema.model_validate_json(response.text)

        if parsed is None:
            raise ValueError("Gemini returned an empty meal analysis response.")

        return {
            "meal_name": parsed.meal_name.strip(),
            "kcal": int(round(parsed.kcal)),
            "protein_g": round(float(parsed.protein_g), 1),
            "carbs_g": round(float(parsed.carbs_g), 1),
            "fat_g": round(float(parsed.fat_g), 1),
            "confidence": parsed.confidence,
            "ai_notes": parsed.ai_notes.strip(),
        }
    except MealAnalysisError:
        raise
    except Exception as exc:
        logger.exception("Gemini meal analysis failed.")
        raise MealAnalysisError(
            "AI meal analysis failed. Please retry or log via Nigerian staples / manual entry.",
            status_code=502,
        ) from exc


def generate_coach_reply(
    user_message: str,
    context_snapshot: dict[str, Any],
    recent_history: list[dict[str, Any]],
) -> str:
    """Generate a full-context coaching reply grounded in the user's 14-day snapshot."""
    client = _get_genai_client()
    if client is None:
        logger.warning("GEMINI_API_KEY is empty — cannot run AI coach chat.")
        raise CoachAIError(
            "AI Coach is unavailable because GEMINI_API_KEY is not configured.",
            status_code=503,
        )

    context_json = json.dumps(context_snapshot, default=str)
    system_prompt = (
        f"{COACH_CHAT_SYSTEM_INSTRUCTION}\n\n"
        f"ATHLETE 14-DAY LIVE CONTEXT SNAPSHOT (JSON):\n{context_json}"
    )

    contents: list[types.Content] = []
    for msg in recent_history[-10:]:
        role = "model" if msg.get("role") == "assistant" else "user"
        text = str(msg.get("content") or "").strip()
        if not text:
            continue
        # Ensure history starts on a user turn and merges/skips consecutive identical roles.
        if not contents and role != "user":
            continue
        if contents and contents[-1].role == role:
            contents[-1].parts.append(types.Part.from_text(text=text))
            continue
        contents.append(
            types.Content(
                role=role,
                parts=[types.Part.from_text(text=text)],
            )
        )

    if contents and contents[-1].role == "user":
        contents.pop()

    contents.append(
        types.Content(
            role="user",
            parts=[types.Part.from_text(text=user_message.strip())],
        )
    )

    try:
        response = generate_with_fallback(
            client=client,
            feature="coach_chat",
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.4,
            ),
        )
        reply_text = (getattr(response, "text", None) or "").strip()
        if not reply_text:
            raise ValueError("Gemini returned an empty coach reply.")
        return reply_text
    except CoachAIError:
        raise
    except Exception as exc:
        logger.exception("Gemini coach reply generation failed.")
        raise CoachAIError(
            "VANTYX Coach could not respond right now. Please try again in a moment.",
            status_code=502,
        ) from exc


def _build_fallback_checkin_report(
    metrics: dict[str, Any],
    profile: dict[str, Any],
) -> str:
    """Deterministic markdown fallback when Gemini is unavailable for a weekly check-in."""
    avg_w = metrics.get("avg_weight_kg")
    prev_w = metrics.get("prev_avg_weight_kg")
    delta_kcal = int(metrics.get("recommended_kcal_delta") or 0)
    reason = str(metrics.get("adjustment_reason") or "Maintain current calories.")
    adherence = float(metrics.get("protein_adherence_pct") or 0.0)
    w_done = int(metrics.get("workouts_completed") or 0)
    w_plan = int(metrics.get("workouts_planned") or 0)
    goal = str(profile.get("goal") or "recomp").replace("_", " ").title()

    weight_line = (
        f"7-day average weight is **{avg_w} kg** "
        + (
            f"(prior week: **{prev_w} kg**)."
            if prev_w is not None
            else "(no prior week baseline yet)."
        )
        if avg_w is not None
        else "No weigh-ins logged over the last 7 days."
    )
    verdict_badge = (
        f"+{delta_kcal} kcal/day"
        if delta_kcal > 0
        else f"{delta_kcal} kcal/day"
        if delta_kcal < 0
        else "HOLD calories"
    )

    return (
        "### 1) Scorecard Verdict\n"
        f"- **Goal:** {goal} | **Calorie Verdict:** **{verdict_badge}**\n"
        f"- {reason}\n\n"
        "### 2) Training & Nutrition Wins/Gaps\n"
        f"- **Weight Trend:** {weight_line}\n"
        f"- **Training Consistency:** Completed **{w_done}/{w_plan}** planned sessions this week.\n"
        f"- **Protein Adherence:** **{adherence}%** across the 7-day window.\n\n"
        "### 3) Next Week's Action Plan\n"
        "- Weigh in fasted at least 4 mornings this week so the 7-day rolling trend stays sharp.\n"
        "- Anchor every meal around a complete protein staple (eggs, stewed beef, chicken, or Titus fish) to keep protein adherence above 80%.\n"
        "- Apply the calorie verdict above if recommended, then push double-progression targets on your primary lifts."
    )


def generate_weekly_checkin_report(
    metrics: dict[str, Any],
    profile: dict[str, Any],
    context_snapshot: dict[str, Any],
) -> str:
    """Generate a structured 3-part weekly check-in report grounded in deterministic metrics."""
    client = _get_genai_client()
    if client is None:
        logger.warning("GEMINI_API_KEY is empty — using deterministic weekly check-in report.")
        return _build_fallback_checkin_report(metrics, profile)

    payload = {
        "deterministic_metrics": metrics,
        "athlete_context_14d": context_snapshot,
    }
    prompt = (
        "Write this week's VANTYX Weekly Check-In coaching report from the exact deterministic metrics "
        "and 14-day context snapshot below.\n"
        f"{json.dumps(payload, default=str)}"
    )

    try:
        response = generate_with_fallback(
            client=client,
            feature="weekly_checkin",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=WEEKLY_REPORT_SYSTEM_INSTRUCTION,
                temperature=0.35,
            ),
        )
        report = (getattr(response, "text", None) or "").strip()
        if not report:
            raise ValueError("Gemini returned an empty weekly check-in report.")
        return report
    except Exception:
        logger.exception("Gemini weekly report failed — returning deterministic markdown summary.")
        return _build_fallback_checkin_report(metrics, profile)


def _normalize_meal_plan_entries(
    entries: list[_GeneratedMealPlanEntry],
    *,
    prefix: str,
    default_slot: str,
    seen_ids: set[str],
) -> list[dict[str, Any]]:
    """Normalize Gemini meal plan entries and guarantee unique IDs and clean numeric precision."""
    normalized: list[dict[str, Any]] = []
    for idx, entry in enumerate(entries, start=1):
        raw_id = entry.id.strip()
        entry_id = raw_id if raw_id and raw_id not in seen_ids else f"{prefix}-{idx}"
        while entry_id in seen_ids:
            entry_id = f"{prefix}-{idx}-{len(seen_ids) + 1}"
        seen_ids.add(entry_id)

        normalized.append(
            {
                "id": entry_id,
                "slot": entry.slot.strip() or default_slot,
                "name": entry.name.strip(),
                "timing": entry.timing.strip() or "Anytime",
                "portions": entry.portions.strip(),
                "calories": max(0, int(round(entry.calories))),
                "protein_g": round(max(0.0, float(entry.protein_g)), 1),
                "carbs_g": round(max(0.0, float(entry.carbs_g)), 1),
                "fat_g": round(max(0.0, float(entry.fat_g)), 1),
                "why_it_helps": entry.why_it_helps.strip(),
            }
        )
    return normalized


def generate_meal_plan(
    *,
    mode: Literal["full_day", "eat_next"],
    goal: str,
    target_calories: int,
    target_protein_g: float,
    remaining_calories: int,
    remaining_protein_g: float,
    weight_kg: float | None = None,
    target_carbs_g: float | None = None,
    target_fat_g: float | None = None,
    activity_level: str | None = None,
    gym_days_per_week: int | None = None,
    preferences: str | None = None,
    logged_meals_today: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Generate a structured daily meal, fruit, hydration, and grocery plan via Gemini Pro (Flash fallback)."""
    client = _get_genai_client()
    if client is None:
        logger.warning("GEMINI_API_KEY is empty — cannot run AI meal planner.")
        raise MealPlanError(
            "AI Meal Planner is unavailable (missing GEMINI_API_KEY).",
            status_code=503,
        )

    normalized_goal = (goal or "recomp").strip().lower()
    goal_label = GOAL_LABELS.get(
        normalized_goal,
        normalized_goal.replace("_", " ").title(),
    )
    resolved_weight = float(weight_kg) if weight_kg and weight_kg > 0 else 75.0
    activity_bonus = 0.5 if activity_level in ("active", "very_active") else 0.3
    baseline_water_l = round(
        max(2.5, min(5.0, resolved_weight * 0.038 + activity_bonus)),
        1,
    )

    cleaned_prefs = preferences.strip() if preferences else ""
    prefs_line = (
        f"- User Preferences / Budget / Pantry: {cleaned_prefs}\n"
        if cleaned_prefs
        else "- User Preferences / Budget / Pantry: None specified (keep practical, affordable Nigerian & gym staples).\n"
    )
    macro_split_line = ""
    if target_carbs_g is not None and target_fat_g is not None:
        macro_split_line = (
            f"- Daily Carb / Fat Targets: {round(target_carbs_g, 1)}g carbs, "
            f"{round(target_fat_g, 1)}g fat\n"
        )

    if mode == "eat_next":
        logged_list = logged_meals_today or []
        if logged_list:
            logged_lines = ", ".join(
                f"{str(m.get('meal_name') or 'Meal').strip()} ({int(m.get('kcal') or 0)} kcal, {round(float(m.get('protein_g') or 0.0), 1)}g P)"
                for m in logged_list[:8]
            )
        else:
            logged_lines = "Nothing logged yet today."

        mode_instructions = (
            "MODE: eat_next (What Should I Eat Next?)\n"
            f"- Already Logged Today: {logged_lines}\n"
            f"- Exact Remaining Today: {remaining_calories} kcal, {remaining_protein_g}g protein\n"
            "Requirements for eat_next:\n"
            "1. Generate 1 to 2 targeted meals in `meals` sized specifically to close today's exact remaining calories and protein without blowing past remaining calories.\n"
            "2. Generate 1 targeted fruit pick in `fruits` (slot='Fruit') with clear timing and recovery/hydration benefit.\n"
            "3. Optionally include 0 to 1 compact protein snack in `snacks` only if needed to finish the remaining protein gap.\n"
            "4. If remaining calories are already <= 150 kcal and remaining protein <= 15g, recommend 1 light hydrating fruit plus a minimal lean protein top-up if protein remains, and acknowledge in `coach_tip` that today's targets are nearly complete.\n"
            "5. Keep `grocery_list` either empty or focused strictly on the key ingredients needed for these next items.\n"
        )
    else:
        mode_instructions = (
            "MODE: full_day (Complete Daily Meal, Fruit & Market Blueprint)\n"
            "Requirements for full_day:\n"
            "1. Generate 3 complete meals in `meals` with slots 'Breakfast', 'Lunch', and 'Dinner'.\n"
            "2. Generate 2 to 3 distinct fruits in `fruits` (slot='Fruit') such as banana, watermelon, orange, pawpaw, pineapple, apple, or cucumber, specifying exact timing (e.g., 'Pre-Workout', 'Hydration', 'Digestion', 'Post-Workout') and benefits.\n"
            "3. Generate 1 to 2 high-protein snacks in `snacks` (slot='Snack') such as boiled eggs, roasted groundnuts + milk, plain/Greek yogurt, or grilled chicken/suya top-up.\n"
            "4. Combined calories across meals + fruits + snacks should closely match the daily target calories (within ~100 kcal), and combined protein should hit the daily protein target.\n"
            "5. Generate a practical 7-day Market / Grocery List in `grocery_list` (8 to 14 items) categorized into 'Proteins', 'Carbs & Staples', 'Fruits & Hydration', and 'Extras' with realistic weekly quantities.\n"
        )

    prompt = (
        "Build a personalized VANTYX Meal & Fruit Plan JSON matching the required schema.\n"
        "ATHLETE PROFILE:\n"
        f"- Goal: {normalized_goal} ({goal_label})\n"
        f"- Body Weight: {resolved_weight:.1f} kg{' (estimated default)' if not weight_kg else ''}\n"
        f"- Activity Level: {activity_level or 'moderate'}"
        + (f" ({gym_days_per_week} gym days/week)" if gym_days_per_week else "")
        + "\n"
        f"- Daily Target Calories: {target_calories} kcal\n"
        f"- Daily Target Protein: {target_protein_g}g\n"
        f"{macro_split_line}"
        f"- Remaining Calories Today: {remaining_calories} kcal\n"
        f"- Remaining Protein Today: {remaining_protein_g}g\n"
        f"- Suggested Daily Water Baseline: ~{baseline_water_l} L\n"
        f"{prefs_line}\n"
        f"{mode_instructions}"
    )

    try:
        response = generate_with_fallback(
            client=client,
            feature="meal_plan",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=MEAL_PLAN_SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                response_schema=_GeneratedMealPlanSchema,
                temperature=0.35,
            ),
        )

        parsed: _GeneratedMealPlanSchema | None = None
        if getattr(response, "parsed", None) is not None:
            parsed = _GeneratedMealPlanSchema.model_validate(response.parsed)
        elif getattr(response, "text", None):
            parsed = _GeneratedMealPlanSchema.model_validate_json(response.text)

        if parsed is None:
            raise ValueError("Gemini returned an empty meal plan response.")

        seen_ids: set[str] = set()
        meals = _normalize_meal_plan_entries(
            parsed.meals,
            prefix="meal",
            default_slot="Meal",
            seen_ids=seen_ids,
        )
        fruits = _normalize_meal_plan_entries(
            parsed.fruits,
            prefix="fruit",
            default_slot="Fruit",
            seen_ids=seen_ids,
        )
        snacks = _normalize_meal_plan_entries(
            parsed.snacks,
            prefix="snack",
            default_slot="Snack",
            seen_ids=seen_ids,
        )
        grocery_list = [
            {
                "item": g.item.strip(),
                "quantity": g.quantity.strip(),
                "category": g.category,
            }
            for g in parsed.grocery_list
            if g.item.strip()
        ]

        water_target = round(float(parsed.water_target_liters), 1)
        if water_target < 1.5 or water_target > 8.0:
            water_target = baseline_water_l

        return {
            "mode": mode,
            "goal_label": goal_label,
            "target_calories": int(target_calories),
            "target_protein_g": round(float(target_protein_g), 1),
            "remaining_calories": max(0, int(remaining_calories)),
            "remaining_protein_g": round(max(0.0, float(remaining_protein_g)), 1),
            "water_target_liters": water_target,
            "coach_tip": parsed.coach_tip.strip(),
            "meals": meals,
            "fruits": fruits,
            "snacks": snacks,
            "grocery_list": grocery_list,
        }
    except MealPlanError:
        raise
    except Exception as exc:
        logger.exception("Gemini meal plan generation failed.")
        raise MealPlanError(
            "AI Meal Planner could not build your plan right now. Please try again in a moment.",
            status_code=502,
        ) from exc
