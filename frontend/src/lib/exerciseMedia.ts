import rawCatalog from "@/data/exerciseCatalog.json";

export interface CatalogExercise {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string | null;
  instructions: string[];
  images: string[];
}

export const EXERCISE_IMAGE_CDN =
  "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises";

export const EXERCISE_CATALOG: CatalogExercise[] =
  rawCatalog as CatalogExercise[];

export function getExerciseImageUrl(path: string): string {
  const cleaned = path.replace(/^\/+/, "");
  return `${EXERCISE_IMAGE_CDN}/${cleaned}`;
}

export function getYouTubeFormSearchUrl(exerciseName: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${exerciseName} proper form exercise`
  )}`;
}

const STOP_WORDS = new Set([
  "with",
  "on",
  "the",
  "a",
  "an",
  "of",
  "to",
  "and",
  "or",
  "in",
  "for",
  "using",
  "attachment",
]);

const TOKEN_NORMALIZATION: Record<string, string> = {
  db: "dumbbell",
  bb: "barbell",
  ez: "ezbar",
  tricep: "triceps",
  bicep: "biceps",
  lat: "lat",
  lats: "lat",
  flyes: "fly",
  flye: "fly",
  flies: "fly",
  raises: "raise",
  curls: "curl",
  rows: "row",
  presses: "press",
  squats: "squat",
  deadlifts: "deadlift",
  pushups: "pushup",
  pullups: "pullup",
  chinups: "chinup",
  extensions: "extension",
  pulldowns: "pulldown",
  pushdowns: "pushdown",
  crunches: "crunch",
  lunges: "lunge",
};

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ez[\s-]*bar/g, "ezbar")
    .replace(/t[\s-]*bar/g, "tbar")
    .replace(/push[\s-]*ups?/g, "pushup")
    .replace(/pull[\s-]*ups?/g, "pullup")
    .replace(/chin[\s-]*ups?/g, "chinup")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(raw: string): string[] {
  const norm = normalizeText(raw);
  if (!norm) return [];
  const words = norm.split(" ").filter((w) => w && !STOP_WORDS.has(w));
  return words.map((w) => TOKEN_NORMALIZATION[w] ?? w);
}

// High-precision alias map for common AI-generated & VANTYX split names -> exact DB names
const EXERCISE_ALIASES: Record<string, string> = {
  "barbell bench press": "Barbell Bench Press - Medium Grip",
  "flat barbell bench press": "Barbell Bench Press - Medium Grip",
  "bench press": "Barbell Bench Press - Medium Grip",
  "barbell back squat": "Barbell Squat",
  "back squat": "Barbell Squat",
  "squat": "Barbell Squat",
  "front squat": "Front Barbell Squat",
  "barbell front squat": "Front Barbell Squat",
  "conventional deadlift": "Barbell Deadlift",
  "deadlift": "Barbell Deadlift",
  "barbell bent over row": "Bent Over Barbell Row",
  "bent over barbell row": "Bent Over Barbell Row",
  "barbell row": "Bent Over Barbell Row",
  "chest supported row": "Dumbbell Incline Row",
  "chest supported dumbbell row": "Dumbbell Incline Row",
  "barbell overhead press": "Barbell Shoulder Press",
  "overhead press": "Barbell Shoulder Press",
  "military press": "Standing Military Press",
  "seated dumbbell shoulder press": "Dumbbell Shoulder Press",
  "dumbbell overhead press": "Dumbbell Shoulder Press",
  "seated dumbbell overhead press": "Dumbbell Shoulder Press",
  "dumbbell flat press": "Dumbbell Bench Press",
  "dumbbell flat bench press": "Dumbbell Bench Press",
  "incline dumbbell press": "Incline Dumbbell Press",
  "incline dumbbell bench press": "Incline Dumbbell Press",
  "cable fly": "Flat Bench Cable Flyes",
  "cable chest fly": "Flat Bench Cable Flyes",
  "dumbbell chest fly": "Dumbbell Flyes",
  "lat pulldown": "Wide-Grip Lat Pulldown",
  "wide grip lat pulldown": "Wide-Grip Lat Pulldown",
  "seated cable row": "Seated Cable Rows",
  "single arm dumbbell row": "One-Arm Dumbbell Row",
  "dumbbell lateral raise": "Side Lateral Raise",
  "lateral raise": "Side Lateral Raise",
  "lateral raises": "Side Lateral Raise",
  "dumbbell rear delt fly": "Seated Bent-Over Rear Delt Raise",
  "face pull": "Face Pull",
  "cable face pull": "Face Pull",
  "cable triceps pushdown": "Triceps Pushdown",
  "cable tricep pushdown": "Triceps Pushdown",
  "tricep pushdown": "Triceps Pushdown",
  "triceps pushdown": "Triceps Pushdown",
  "rope triceps pushdown": "Triceps Pushdown - Rope Attachment",
  "overhead triceps extension": "Cable Rope Overhead Triceps Extension",
  "overhead tricep extension": "Cable Rope Overhead Triceps Extension",
  "dumbbell skull crusher": "Decline Dumbbell Triceps Extension",
  "ezbar curl": "EZ-Bar Curl",
  "ez bar curl": "EZ-Bar Curl",
  "incline dumbbell curl": "Incline Dumbbell Curl",
  "alternating dumbbell curl": "Alternate Incline Dumbbell Curl",
  "hammer curl": "Hammer Curls",
  "dumbbell hammer curl": "Hammer Curls",
  "romanian deadlift": "Romanian Deadlift",
  "dumbbell romanian deadlift": "Stiff-Legged Dumbbell Deadlift",
  "rdl": "Romanian Deadlift",
  "leg press": "Leg Press",
  "hack squat": "Hack Squat",
  "bulgarian split squat": "Split Squat with Dumbbells",
  "dumbbell bulgarian split squat": "Split Squat with Dumbbells",
  "dumbbell goblet squat": "Goblet Squat",
  "lying leg curl": "Lying Leg Curls",
  "seated leg curl": "Seated Leg Curl",
  "leg extension": "Leg Extensions",
  "standing calf raise": "Standing Calf Raises",
  "seated calf raise": "Seated Calf Raise",
  "kneeling cable crunch": "Cable Crunch",
  "cable crunch": "Cable Crunch",
  "hanging leg raise": "Hanging Leg Raise",
  "pullup": "Pullups",
  "pull up": "Pullups",
  "chinup": "Chin-Up",
  "chin up": "Chin-Up",
  "pushup": "Pushups",
  "push up": "Pushups",
  "walking lunges": "Barbell Walking Lunge",
  "dumbbell pullover": "Straight-Arm Dumbbell Pullover",
};

const byExactName = new Map<string, CatalogExercise>();
const catalogTokens: { item: CatalogExercise; tokens: Set<string> }[] = [];

for (const item of EXERCISE_CATALOG) {
  byExactName.set(item.name.toLowerCase(), item);
  byExactName.set(normalizeText(item.name), item);
  catalogTokens.push({
    item,
    tokens: new Set(tokenize(item.name)),
  });
}

export function findExerciseVisual(
  exerciseName: string
): CatalogExercise | null {
  const trimmed = exerciseName.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const normalized = normalizeText(trimmed);

  // 1. Direct lookup
  const direct = byExactName.get(lower) ?? byExactName.get(normalized);
  if (direct) return direct;

  // 2. Alias lookup
  const aliasTarget = EXERCISE_ALIASES[lower] ?? EXERCISE_ALIASES[normalized];
  if (aliasTarget) {
    const aliased = byExactName.get(aliasTarget.toLowerCase());
    if (aliased) return aliased;
  }

  // 3. Token-overlap fuzzy matching
  const queryTokens = tokenize(trimmed);
  if (queryTokens.length === 0) return null;

  const querySet = new Set(queryTokens);
  let bestMatch: CatalogExercise | null = null;
  let bestScore = 0;

  for (const { item, tokens } of catalogTokens) {
    if (tokens.size === 0) continue;

    let overlap = 0;
    for (const tok of querySet) {
      if (tokens.has(tok)) overlap += 1;
    }
    if (overlap === 0) continue;

    // Require >= 2 matching tokens for multi-word queries unless it's a near-exact containment
    if (querySet.size >= 2 && overlap < 2 && tokens.size > 1) {
      continue;
    }

    const recall = overlap / querySet.size;
    const precision = overlap / tokens.size;
    const score = 0.65 * recall + 0.35 * precision;

    if (score > bestScore) {
      bestScore = score;
      bestMatch = item;
    }
  }

  if (bestScore >= 0.55) {
    return bestMatch;
  }

  return null;
}

export const MUSCLE_FILTER_GROUPS: {
  id: string;
  label: string;
  muscles: string[];
}[] = [
  { id: "all", label: "All", muscles: [] },
  { id: "biceps", label: "Biceps", muscles: ["biceps"] },
  { id: "triceps", label: "Triceps", muscles: ["triceps"] },
  { id: "chest", label: "Chest", muscles: ["chest"] },
  {
    id: "back",
    label: "Back",
    muscles: ["lats", "middle back", "lower back", "traps"],
  },
  { id: "shoulders", label: "Shoulders", muscles: ["shoulders"] },
  {
    id: "legs",
    label: "Legs",
    muscles: [
      "quadriceps",
      "hamstrings",
      "glutes",
      "calves",
      "abductors",
      "adductors",
    ],
  },
  { id: "abs", label: "Abs", muscles: ["abdominals"] },
];
