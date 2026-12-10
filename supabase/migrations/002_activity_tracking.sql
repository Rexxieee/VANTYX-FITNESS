-- ============================================================================
-- VANTYX — Migration 002: Cross-Platform Movement, Step Tracking & Auto-Sync
-- ============================================================================
-- Adds daily_step_goal and activity_sync_token to public.profiles, plus the
-- public.daily_activity table with strict per-user RLS policies.
-- Safe to run multiple times (idempotent).
-- ============================================================================

alter table public.profiles
  add column if not exists daily_step_goal integer not null default 8000
    check (daily_step_goal between 1000 and 50000),
  add column if not exists activity_sync_token text;

create unique index if not exists idx_profiles_activity_sync_token
  on public.profiles (activity_sync_token)
  where activity_sync_token is not null;

-- ============================================================================
-- DAILY ACTIVITY (Steps, Distance, Active Calories, Active Minutes)
-- ============================================================================
create table if not exists public.daily_activity (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  activity_date   date not null default current_date,
  steps           integer not null default 0 check (steps >= 0),
  distance_km     numeric(7,2) not null default 0 check (distance_km >= 0),
  active_kcal     integer not null default 0 check (active_kcal >= 0),
  active_minutes  integer not null default 0 check (active_minutes >= 0),
  source          text not null default 'live_sensor'
    check (source in ('live_sensor', 'manual', 'apple_health', 'android_sync')),
  updated_at      timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  constraint uq_daily_activity_user_date unique (user_id, activity_date)
);

create index if not exists idx_daily_activity_user_date_desc
  on public.daily_activity (user_id, activity_date desc);

drop trigger if exists trg_daily_activity_updated_at on public.daily_activity;
create trigger trg_daily_activity_updated_at
  before update on public.daily_activity
  for each row
  execute function public.set_updated_at();

alter table public.daily_activity enable row level security;

drop policy if exists "daily_activity_select_own" on public.daily_activity;
create policy "daily_activity_select_own"
  on public.daily_activity for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "daily_activity_insert_own" on public.daily_activity;
create policy "daily_activity_insert_own"
  on public.daily_activity for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "daily_activity_update_own" on public.daily_activity;
create policy "daily_activity_update_own"
  on public.daily_activity for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "daily_activity_delete_own" on public.daily_activity;
create policy "daily_activity_delete_own"
  on public.daily_activity for delete
  to authenticated
  using (auth.uid() = user_id);
