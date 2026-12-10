-- ============================================================================
-- VANTYX — Supabase PostgreSQL Schema & Private Storage Policies
-- ============================================================================
-- Run this file once in the Supabase SQL Editor (or via Supabase CLI migrations).
-- Public signup should be DISABLED in Supabase Auth settings (single-user app).
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Utility trigger function: automatically bump updated_at on row modification
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  full_name         text,
  weight_kg         numeric(5,2) check (weight_kg > 0),
  height_cm         numeric(5,2) check (height_cm > 0),
  age               integer check (age > 0 and age < 130),
  sex               text check (sex in ('male', 'female')),
  activity_level    text check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  goal              text not null default 'recomp' check (goal in ('cut', 'lean_bulk', 'recomp')),
  gym_days_per_week integer check (gym_days_per_week between 1 and 7),
  target_kcal       integer check (target_kcal > 0),
  target_protein_g  integer check (target_protein_g >= 0),
  target_carbs_g    integer check (target_carbs_g >= 0),
  target_fat_g      integer check (target_fat_g >= 0),
  updated_at        timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete
  to authenticated
  using (auth.uid() = id);

-- ============================================================================
-- 2. WORKOUT TEMPLATES
-- exercises JSONB element schema:
--   {
--     "name": string,
--     "muscle_group": string,
--     "target_sets": integer,
--     "min_reps": integer,
--     "max_reps": integer,
--     "rest_sec": integer,
--     "is_lower_body": boolean
--   }
-- ============================================================================
create table if not exists public.workout_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  day_name    text not null,
  day_order   integer not null check (day_order >= 0),
  is_active   boolean not null default true,
  exercises   jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  created_at  timestamptz not null default now()
);

create index if not exists idx_workout_templates_user_active_order
  on public.workout_templates (user_id, is_active, day_order);

alter table public.workout_templates enable row level security;

drop policy if exists "workout_templates_select_own" on public.workout_templates;
create policy "workout_templates_select_own"
  on public.workout_templates for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "workout_templates_insert_own" on public.workout_templates;
create policy "workout_templates_insert_own"
  on public.workout_templates for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "workout_templates_update_own" on public.workout_templates;
create policy "workout_templates_update_own"
  on public.workout_templates for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workout_templates_delete_own" on public.workout_templates;
create policy "workout_templates_delete_own"
  on public.workout_templates for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 3. WORKOUT SESSIONS
-- ============================================================================
create table if not exists public.workout_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  template_id      uuid references public.workout_templates(id) on delete set null,
  session_date     date not null default current_date,
  day_name         text not null,
  duration_min     integer check (duration_min >= 0),
  total_volume_kg  numeric(10,2) not null default 0 check (total_volume_kg >= 0),
  notes            text,
  completed        boolean not null default false,
  created_at       timestamptz not null default now()
);

create index if not exists idx_workout_sessions_user_date
  on public.workout_sessions (user_id, session_date desc, created_at desc);

create index if not exists idx_workout_sessions_template_id
  on public.workout_sessions (template_id);

alter table public.workout_sessions enable row level security;

drop policy if exists "workout_sessions_select_own" on public.workout_sessions;
create policy "workout_sessions_select_own"
  on public.workout_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "workout_sessions_insert_own" on public.workout_sessions;
create policy "workout_sessions_insert_own"
  on public.workout_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "workout_sessions_update_own" on public.workout_sessions;
create policy "workout_sessions_update_own"
  on public.workout_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workout_sessions_delete_own" on public.workout_sessions;
create policy "workout_sessions_delete_own"
  on public.workout_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 4. WORKOUT SETS
-- ============================================================================
create table if not exists public.workout_sets (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  session_id     uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_name  text not null,
  set_number     integer not null check (set_number > 0),
  weight_kg      numeric(6,2) not null check (weight_kg >= 0),
  reps           integer not null check (reps > 0),
  rpe            numeric(3,1) check (rpe >= 1.0 and rpe <= 10.0),
  est_1rm        numeric(7,2) check (est_1rm >= 0),
  is_pr          boolean not null default false,
  created_at     timestamptz not null default now()
);

create index if not exists idx_workout_sets_session_exercise
  on public.workout_sets (session_id, exercise_name, set_number);

create index if not exists idx_workout_sets_user_exercise_history
  on public.workout_sets (user_id, exercise_name, created_at desc);

create index if not exists idx_workout_sets_user_prs
  on public.workout_sets (user_id, exercise_name, est_1rm desc)
  where is_pr = true;

alter table public.workout_sets enable row level security;

drop policy if exists "workout_sets_select_own" on public.workout_sets;
create policy "workout_sets_select_own"
  on public.workout_sets for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "workout_sets_insert_own" on public.workout_sets;
create policy "workout_sets_insert_own"
  on public.workout_sets for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "workout_sets_update_own" on public.workout_sets;
create policy "workout_sets_update_own"
  on public.workout_sets for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workout_sets_delete_own" on public.workout_sets;
create policy "workout_sets_delete_own"
  on public.workout_sets for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 5. STAPLE FOODS
-- user_id IS NULL     -> built-in default staple visible to all authenticated users
-- user_id IS NOT NULL -> custom user-added staple visible/editable only by owner
-- ============================================================================
create table if not exists public.staple_foods (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references auth.users(id) on delete cascade,
  name           text not null,
  category       text not null check (category in ('protein', 'carb', 'combo', 'other')),
  serving_label  text not null,
  kcal           integer not null check (kcal >= 0),
  protein_g      numeric(6,2) not null check (protein_g >= 0),
  carbs_g        numeric(6,2) not null check (carbs_g >= 0),
  fat_g          numeric(6,2) not null check (fat_g >= 0),
  notes          text,
  is_favorite    boolean not null default false,
  created_at     timestamptz not null default now()
);

create unique index if not exists idx_staple_foods_builtin_name
  on public.staple_foods (name)
  where user_id is null;

create index if not exists idx_staple_foods_user_category
  on public.staple_foods (user_id, category, is_favorite desc);

alter table public.staple_foods enable row level security;

drop policy if exists "staple_foods_select_default_or_own" on public.staple_foods;
create policy "staple_foods_select_default_or_own"
  on public.staple_foods for select
  to authenticated
  using (user_id is null or auth.uid() = user_id);

drop policy if exists "staple_foods_insert_own" on public.staple_foods;
create policy "staple_foods_insert_own"
  on public.staple_foods for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "staple_foods_update_own" on public.staple_foods;
create policy "staple_foods_update_own"
  on public.staple_foods for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "staple_foods_delete_own" on public.staple_foods;
create policy "staple_foods_delete_own"
  on public.staple_foods for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 6. MEAL LOGS
-- ============================================================================
create table if not exists public.meal_logs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  logged_date  date not null default current_date,
  meal_name    text not null,
  kcal         integer not null check (kcal >= 0),
  protein_g    numeric(6,2) not null check (protein_g >= 0),
  carbs_g      numeric(6,2) not null check (carbs_g >= 0),
  fat_g        numeric(6,2) not null check (fat_g >= 0),
  photo_path   text,
  source       text not null check (source in ('vision', 'text', 'staple')),
  ai_notes     text,
  created_at   timestamptz not null default now()
);

create index if not exists idx_meal_logs_user_date
  on public.meal_logs (user_id, logged_date desc, created_at desc);

alter table public.meal_logs enable row level security;

drop policy if exists "meal_logs_select_own" on public.meal_logs;
create policy "meal_logs_select_own"
  on public.meal_logs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "meal_logs_insert_own" on public.meal_logs;
create policy "meal_logs_insert_own"
  on public.meal_logs for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "meal_logs_update_own" on public.meal_logs;
create policy "meal_logs_update_own"
  on public.meal_logs for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "meal_logs_delete_own" on public.meal_logs;
create policy "meal_logs_delete_own"
  on public.meal_logs for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 7. DAILY WEIGH-INS
-- ============================================================================
create table if not exists public.daily_weighins (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  weigh_date  date not null default current_date,
  weight_kg   numeric(5,2) not null check (weight_kg > 0),
  created_at  timestamptz not null default now(),
  constraint uq_daily_weighins_user_date unique (user_id, weigh_date)
);

create index if not exists idx_daily_weighins_user_date_desc
  on public.daily_weighins (user_id, weigh_date desc);

alter table public.daily_weighins enable row level security;

drop policy if exists "daily_weighins_select_own" on public.daily_weighins;
create policy "daily_weighins_select_own"
  on public.daily_weighins for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "daily_weighins_insert_own" on public.daily_weighins;
create policy "daily_weighins_insert_own"
  on public.daily_weighins for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "daily_weighins_update_own" on public.daily_weighins;
create policy "daily_weighins_update_own"
  on public.daily_weighins for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "daily_weighins_delete_own" on public.daily_weighins;
create policy "daily_weighins_delete_own"
  on public.daily_weighins for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 8. PROGRESS PHOTOS
-- ============================================================================
create table if not exists public.progress_photos (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  photo_date          date not null default current_date,
  pose_tag            text not null default 'front' check (pose_tag in ('front', 'side', 'back', 'other')),
  storage_path        text not null,
  weight_kg_snapshot  numeric(5,2) check (weight_kg_snapshot > 0),
  notes               text,
  created_at          timestamptz not null default now()
);

create index if not exists idx_progress_photos_user_date_pose
  on public.progress_photos (user_id, photo_date desc, pose_tag);

alter table public.progress_photos enable row level security;

drop policy if exists "progress_photos_select_own" on public.progress_photos;
create policy "progress_photos_select_own"
  on public.progress_photos for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "progress_photos_insert_own" on public.progress_photos;
create policy "progress_photos_insert_own"
  on public.progress_photos for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "progress_photos_update_own" on public.progress_photos;
create policy "progress_photos_update_own"
  on public.progress_photos for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "progress_photos_delete_own" on public.progress_photos;
create policy "progress_photos_delete_own"
  on public.progress_photos for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 9. WEEKLY CHECK-INS
-- ============================================================================
create table if not exists public.weekly_checkins (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references auth.users(id) on delete cascade,
  week_start_date         date not null,
  avg_weight_kg           numeric(5,2) check (avg_weight_kg > 0),
  prev_avg_weight_kg      numeric(5,2) check (prev_avg_weight_kg > 0),
  workouts_completed      integer not null default 0 check (workouts_completed >= 0),
  workouts_planned        integer not null default 0 check (workouts_planned >= 0),
  protein_adherence_pct   numeric(5,2) check (protein_adherence_pct >= 0 and protein_adherence_pct <= 100),
  recommended_kcal_delta  integer not null default 0,
  applied                 boolean not null default false,
  ai_report               text,
  created_at              timestamptz not null default now(),
  constraint uq_weekly_checkins_user_week unique (user_id, week_start_date)
);

create index if not exists idx_weekly_checkins_user_week_desc
  on public.weekly_checkins (user_id, week_start_date desc);

alter table public.weekly_checkins enable row level security;

drop policy if exists "weekly_checkins_select_own" on public.weekly_checkins;
create policy "weekly_checkins_select_own"
  on public.weekly_checkins for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "weekly_checkins_insert_own" on public.weekly_checkins;
create policy "weekly_checkins_insert_own"
  on public.weekly_checkins for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "weekly_checkins_update_own" on public.weekly_checkins;
create policy "weekly_checkins_update_own"
  on public.weekly_checkins for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "weekly_checkins_delete_own" on public.weekly_checkins;
create policy "weekly_checkins_delete_own"
  on public.weekly_checkins for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 10. COACH MESSAGES
-- ============================================================================
create table if not exists public.coach_messages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_coach_messages_user_created
  on public.coach_messages (user_id, created_at desc);

alter table public.coach_messages enable row level security;

drop policy if exists "coach_messages_select_own" on public.coach_messages;
create policy "coach_messages_select_own"
  on public.coach_messages for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "coach_messages_insert_own" on public.coach_messages;
create policy "coach_messages_insert_own"
  on public.coach_messages for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "coach_messages_update_own" on public.coach_messages;
create policy "coach_messages_update_own"
  on public.coach_messages for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "coach_messages_delete_own" on public.coach_messages;
create policy "coach_messages_delete_own"
  on public.coach_messages for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 11. PRIVATE SUPABASE STORAGE BUCKETS & RLS POLICIES
-- Buckets: 'meal-photos' and 'progress-photos' (private; signed URLs only)
-- Folder convention: '{auth.uid()}/<filename>'
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'meal-photos',
    'meal-photos',
    false,
    10485760, -- 10 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
  ),
  (
    'progress-photos',
    'progress-photos',
    false,
    15728640, -- 15 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
  )
on conflict (id) do update
set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- meal-photos policies (owner-only inside '{auth.uid()}/')
drop policy if exists "meal_photos_select_own_folder" on storage.objects;
create policy "meal_photos_select_own_folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "meal_photos_insert_own_folder" on storage.objects;
create policy "meal_photos_insert_own_folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "meal_photos_update_own_folder" on storage.objects;
create policy "meal_photos_update_own_folder"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "meal_photos_delete_own_folder" on storage.objects;
create policy "meal_photos_delete_own_folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- progress-photos policies (owner-only inside '{auth.uid()}/')
drop policy if exists "progress_photos_select_own_folder" on storage.objects;
create policy "progress_photos_select_own_folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "progress_photos_insert_own_folder" on storage.objects;
create policy "progress_photos_insert_own_folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "progress_photos_update_own_folder" on storage.objects;
create policy "progress_photos_update_own_folder"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "progress_photos_delete_own_folder" on storage.objects;
create policy "progress_photos_delete_own_folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
