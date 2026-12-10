# VANTYX — Master Architecture & Engineering Specification

> **Status:** Phase 1 Foundation Complete (Monorepo, Schema, Seed Data, Env Templates)  
> **Scope:** Non-negotiable architectural, visual, security, and engineering standards governing all build phases of VANTYX.

---

## 1. Product Identity & Access Model

- **App Name:** **VANTYX**
- **Category:** Personal Mobile-First AI Gym Coach Progressive Web App (PWA)
- **Tenancy:** Single-user private application (owner-only access; no public onboarding, social feeds, or multi-tenant billing).
- **Primary Environment:** Mobile Safari / Chrome installed as a standalone PWA, with responsive support on desktop.

---

## 2. Technology Stack & Deployment

| Layer | Technology | Hosting |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), TypeScript, Tailwind CSS, Recharts, PWA Web App Manifest | Vercel |
| **Backend** | Python FastAPI, Pydantic v2, Supabase Python SDK (`supabase`), Google GenAI SDK (`google-genai`) | Render |
| **Database** | Supabase PostgreSQL (UUID PKs, strict Row Level Security on every table) | Supabase |
| **Auth** | Supabase Auth (Email/Password; public signups disabled) | Supabase |
| **Object Storage** | Supabase Storage — two private buckets (`meal-photos`, `progress-photos`) accessed exclusively via time-limited signed URLs | Supabase |

---

## 3. Monorepo Directory Structure

```text
vantyx/
├── ARCHITECTURE.md                  # Master specification (this file)
├── supabase/
│   ├── schema.sql                   # Tables, indexes, RLS policies, private storage buckets
│   └── seed_staples.sql             # Built-in default staple foods (Nigerian & gym essentials)
├── backend/
│   ├── .env.example                 # FastAPI environment variable template
│   └── app/
│       ├── models/                  # Pydantic v2 request/response schemas
│       ├── services/                # Deterministic math_engine.py, Gemini AI service, Supabase client
│       └── routers/                 # FastAPI route handlers (JWT-protected)
└── frontend/
    ├── .env.local.example           # Next.js environment variable template
    ├── public/                      # PWA manifest, app icons, static assets
    └── src/
        ├── app/                     # Next.js 15 App Router pages & layouts
        ├── components/              # UI components & mobile 5-tab navigation shell
        └── lib/                     # Supabase browser/server clients, FastAPI client, formatting utils
```

---

## 4. Design System — Stealth Dark Mode (Aggressive Powerlifting Aesthetic)

VANTYX is dark-mode only. Every screen must prioritize high contrast under gym lighting, fast one-handed logging, and crisp tabular numeric alignment.

### 4.1 Color Tokens

| Token | Role | Hex / Value |
| :--- | :--- | :--- |
| `--bg-canvas` | Obsidian (Page Canvas) | `#09090B` |
| `--bg-surface` | Carbon (Cards, Sheets, Nav Bar) | `#121215` |
| `--bg-elevated` | Elevated Surface (Modals, Inputs, Active Tiles) | `#18181C` |
| `--border-hairline` | Hairline Border (1px crisp structural dividers) | `#222228` |
| `--accent-primary` | Crimson Red (Primary CTAs, Active Tab, PR Highlights) | `#FF2E4C` |
| `--accent-hover` | Crimson Hover / Pressed State | `#E11D48` |
| `--accent-subtle` | Crimson Subtle Tint (Badges, Selected Pills) | `rgba(255, 46, 76, 0.14)` |
| `--semantic-success` | Protein / Goal Hit, Completed Set | `#22C55E` |
| `--semantic-warning` | High RPE (≥ 9.0), Caution, Deficit/Surplus Drift | `#F59E0B` |
| `--text-primary` | Primary Text | `#FAFAFA` |
| `--text-muted` | Secondary / Muted Labels | `#A1A1AA` |

### 4.2 Typography

- **UI & Labels:** `Inter` — headings, button labels, exercise names, coaching narratives.
- **Metrics & Data:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` (`tabular-nums`) — **mandatory** for all weights (`kg`), reps, RPE, estimated 1RM, calorie/macro counters, rest timers, rolling weight averages, and PR badges.

### 4.3 Mobile-First Navigation Architecture

Persistent bottom navigation bar with exactly **5 tabs** (safe-area inset aware for iOS/Android standalone PWA):

1. **Today** — Daily readiness snapshot: calorie/macro ring & progress bars, today's scheduled workout CTA, quick weigh-in input, streak/adherence glance.
2. **Workout** — Active training logger: template selection, live set-by-set weight/reps/RPE entry, automatic rest timer, double-progression overload target hints, real-time Epley 1RM & PR badge feedback.
3. **Diet** — Nutrition hub: one-tap staple foods logger, plate photo upload (Gemini Vision), natural-language meal parser (Gemini Text), daily macro breakdown.
4. **Progress** — Analytics & physique tracking: Recharts 7-day rolling weight trend, strength/e1RM progression charts, private progress photo comparison viewer (`front` / `side` / `back`), weekly check-in audit history.
5. **Coach** — Full-context AI Gym Coach chat & structured weekly review generator.

---

## 5. Engineering Boundary: Deterministic Python vs. Gemini AI

This separation is **strict and non-negotiable**. LLMs must never be trusted with arithmetic, progression math, or PR detection.

### 5.1 Deterministic Layer (`backend/app/services/math_engine.py`)

All quantitative calculations MUST execute in pure, unit-tested Python:

| Capability | Deterministic Formula / Rule |
| :--- | :--- |
| **BMR (Mifflin-St Jeor)** | Male: `(10 * weight_kg) + (6.25 * height_cm) - (5 * age) + 5`<br>Female: `(10 * weight_kg) + (6.25 * height_cm) - (5 * age) - 161` |
| **TDEE** | `BMR * activity_multiplier` where `activity_level` maps to:<br>`sedentary`: `1.2`, `light`: `1.375`, `moderate`: `1.55`, `active`: `1.725`, `very_active`: `1.9` |
| **Goal Macro Splits** | Goal adjustments (`cut`, `lean_bulk`, `recomp`) compute exact `target_kcal`, `target_protein_g`, `target_carbs_g`, and `target_fat_g` deterministically from bodyweight and TDEE. |
| **Estimated 1RM (Epley)** | `est_1rm = weight_kg * (1 + reps / 30)` (for `reps == 1`, `est_1rm = weight_kg`). |
| **PR Detection** | Compare computed `est_1rm` (and rep/weight record) against historical max in `workout_sets` for the same `(user_id, exercise_name)`. |
| **Double-Progression Overload Targets** | Inspect prior session sets against template `[min_reps, max_reps]`. When all target sets hit `max_reps` cleanly (within RPE threshold), recommend load increment (`+2.5 kg` upper body / `+5.0 kg` when `is_lower_body = true`) and reset target to `min_reps`; otherwise hold load and target `+1` rep. |
| **7-Day Rolling Weight Average** | Compute trailing 7-day arithmetic mean from `daily_weighins` and week-over-week delta (`avg_weight_kg - prev_avg_weight_kg`) to drive `recommended_kcal_delta`. |

### 5.2 Generative AI Layer (Google GenAI SDK — Gemini)

Gemini MUST ONLY be invoked for tasks requiring language/vision intelligence:

1. **Structured JSON Workout Split Generation** — Generates training templates conforming strictly to the `workout_templates.exercises` JSON schema (`name`, `muscle_group`, `target_sets`, `min_reps`, `max_reps`, `rest_sec`, `is_lower_body`) using Gemini structured outputs + Pydantic v2 validation.
2. **Multimodal Meal Macro Estimation (Vision + Text)** — Estimates `meal_name`, `kcal`, `protein_g`, `carbs_g`, `fat_g`, and `ai_notes` from meal plate photos or free-text descriptions, with explicit culinary awareness of West African / Nigerian meals (e.g., white rice & tomato/palm-oil stew, stewed beef, ponmo, boiled/fried plantain/dodo, swallow & soups, suya, moi-moi, jollof).
3. **Full-Context Conversational Coaching & Weekly Review Narratives** — Synthesizes pre-computed metrics from `math_engine.py` (never recomputing them) alongside recent workouts, macros, weight trends, and goals into actionable coaching advice and weekly check-in reports.

---

## 6. Authentication & Security Architecture

### 6.1 Single-User Private Access

- **Public signup is DISABLED** in Supabase Auth (`Authentication → Providers → Email → Allow new users to sign up: OFF`).
- The sole owner account is provisioned directly in the Supabase Dashboard (or Admin API).
- No registration routes or public data endpoints exist in Next.js or FastAPI.

### 6.2 Request Authentication Flow

```text
[Next.js PWA]
  │ 1. Signs in via Supabase Auth (@supabase/ssr) → obtains access_token (JWT)
  │ 2. Sends Authorization: Bearer <supabase_jwt> on every FastAPI request
  ▼
[FastAPI Backend]
  │ 3. FastAPI dependency verifies JWT signature (SUPABASE_JWT_SECRET / JWKS),
  │    expiration, and audience, extracting user_id = claims["sub"]
  │ 4. Queries/writes Supabase scoped strictly to authenticated user_id
  ▼
[Supabase PostgreSQL & Storage]
  │ 5. Row Level Security enforces auth.uid() = user_id on all tables
  │ 6. Private buckets enforce folder ownership: {auth.uid()}/<object_name>
```

### 6.3 Storage Privacy Rules

- Buckets `meal-photos` and `progress-photos` are strictly **private** (`public = false`).
- All uploaded object keys MUST be prefixed with `{user_id}/` (e.g., `{user_id}/2026-12-09/front-uuid.webp`).
- Images are never served via public URLs; the backend or authenticated Supabase client generates short-lived **signed URLs** for rendering in the PWA.

---

## 7. Database Schema Summary

Defined canonically in [`supabase/schema.sql`](supabase/schema.sql):

| Table | Purpose | RLS Policy |
| :--- | :--- | :--- |
| `profiles` | User biometrics, goal (`cut`/`lean_bulk`/`recomp`), daily macro targets | `auth.uid() = id` |
| `workout_templates` | Active training split days & JSONB exercise definitions | `auth.uid() = user_id` |
| `workout_sessions` | Completed/in-progress training sessions & volume totals | `auth.uid() = user_id` |
| `workout_sets` | Individual logged sets, RPE, computed Epley `est_1rm`, `is_pr` flag | `auth.uid() = user_id` |
| `staple_foods` | Built-in (`user_id IS NULL`) + user custom quick-log foods | SELECT: `user_id IS NULL OR auth.uid() = user_id`; Write: `auth.uid() = user_id` |
| `meal_logs` | Daily food entries from `vision`, `text`, or `staple` sources | `auth.uid() = user_id` |
| `daily_weighins` | Morning scale weights (`UNIQUE(user_id, weigh_date)`) | `auth.uid() = user_id` |
| `progress_photos` | Private physique photo references (`front`/`side`/`back`/`other`) | `auth.uid() = user_id` |
| `weekly_checkins` | Deterministic weekly rollups + calorie delta + Gemini narrative report | `auth.uid() = user_id` |
| `coach_messages` | Persistent `user` / `assistant` coaching conversation history | `auth.uid() = user_id` |

---

## 8. Phased Build Roadmap

- **Phase 1 (Current):** Monorepo folder layout, `ARCHITECTURE.md`, `supabase/schema.sql`, `supabase/seed_staples.sql`, and `.env` templates.
- **Phase 2:** FastAPI backend core — JWT verification dependency, `math_engine.py` (+ unit tests), Supabase service layer, and Gemini AI service.
- **Phase 3:** FastAPI routers — profile/targets, workouts/templates/sets, diet/staples/meal-vision, progress/weigh-ins/photos/weekly-checkins, and coach chat.
- **Phase 4:** Next.js 15 PWA foundation — Tailwind Stealth Dark design tokens, `Inter` + `JetBrains Mono`, Supabase Auth login gate, and 5-tab mobile bottom nav shell.
- **Phase 5:** Feature screens — `Today`, `Workout`, `Diet`, `Progress` (Recharts + signed photo comparisons), and `Coach`.
- **Phase 6:** PWA polish (manifest, icons, offline shell) and Vercel + Render production deployment.
