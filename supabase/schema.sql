-- ============================================================================
-- OU StudyTrack — Supabase Postgres Schema (Phase 1)
-- Chạy 1 lần trong Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Tasks & Deadlines (LMS, Thủ công, ĐRL, Mail)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text,
  title text not null,
  description text default '',
  course_code text default '',
  source text not null default 'manual' check (source in ('lms', 'manual', 'drl', 'mail')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_at timestamptz not null,
  source_url text,
  reminder_offsets integer[] not null default '{1440,360,120,30}',
  sent_reminders integer[] not null default '{}',
  google_event_id text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index if not exists idx_tasks_user_external_id
  on public.tasks (user_id, external_id)
  where external_id is not null;

create index if not exists idx_tasks_user_due
  on public.tasks (user_id, status, due_at)
  where deleted_at is null;

-- 2. Class Sessions (TKB mở rộng từ file Excel OU)
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  semester_key text not null,
  course_code text not null,
  course_name text not null,
  group_code text default '',
  credits numeric(4,1) not null default 0,
  class_name text default '',
  day_of_week integer not null check (day_of_week >= 2 and day_of_week <= 8),
  start_period integer not null,
  period_count integer not null,
  date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  room text default '',
  is_online boolean not null default false,
  lecturer text default '',
  campus_preset text not null default 'nha_be',
  google_event_id text,
  gcal_sync_status text not null default 'pending' check (gcal_sync_status in ('pending', 'synced', 'deleted')),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Upgrade existing class_sessions.credits column cleanly to support 1.5-credit GDTC courses
alter table public.class_sessions
  alter column credits type numeric(4,1) using credits::numeric(4,1);

create index if not exists idx_class_sessions_user_date
  on public.class_sessions (user_id, date)
  where deleted_at is null;

create index if not exists idx_class_sessions_gcal_pending
  on public.class_sessions (user_id, gcal_sync_status)
  where gcal_sync_status in ('pending', 'deleted');

-- 3. Web Push Subscriptions (Mac & iPhone PWA)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_label text default 'Device',
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);

create index if not exists idx_push_subs_user
  on public.push_subscriptions (user_id);

-- 4. Sync Logs (Nhật ký chạy nền từ Google Apps Script & API)
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default 'gas',
  status text not null default 'ok' check (status in ('ok', 'error')),
  summary text not null,
  details text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sync_logs_user_created
  on public.sync_logs (user_id, created_at desc);

-- ============================================================================
-- Row Level Security (RLS) — Bảo vệ tuyệt đối dữ liệu cá nhân
-- ============================================================================
alter table public.tasks enable row level security;
alter table public.class_sessions enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.sync_logs enable row level security;

drop policy if exists "Owner full access on tasks" on public.tasks;
create policy "Owner full access on tasks"
  on public.tasks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Owner full access on class_sessions" on public.class_sessions;
create policy "Owner full access on class_sessions"
  on public.class_sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Owner full access on push_subscriptions" on public.push_subscriptions;
create policy "Owner full access on push_subscriptions"
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Owner read sync_logs" on public.sync_logs;
create policy "Owner read sync_logs"
  on public.sync_logs for select
  using (auth.uid() = user_id);

-- 5. User Settings (Lưu LMS_ICS_URL & link lớp Online từng môn ngay từ giao diện App)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  lms_ics_url text default '',
  campus_preset text default 'nha_be',
  semester_key text default '20261',
  course_links jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings
  add column if not exists course_links jsonb not null default '{}'::jsonb;

alter table public.user_settings
  add column if not exists evening_report_enabled boolean not null default true,
  add column if not exists evening_report_time text not null default '21:00',
  add column if not exists evening_report_email boolean not null default false,
  add column if not exists timetable_palette jsonb,
  add column if not exists custom_campuses jsonb;

alter table public.user_settings enable row level security;

drop policy if exists "Owner full access on user_settings" on public.user_settings;
create policy "Owner full access on user_settings"
  on public.user_settings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Grade Records (Bảng điểm chi tiết từ tienichsv.ou.edu.vn)
create table if not exists public.grade_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  semester_name text not null,
  semester_order integer not null,
  course_code text not null,
  group_code text default '',
  course_name text not null,
  credits numeric(4,1) not null default 0,
  process_score numeric(4,2),
  exam_score numeric(4,2),
  score_10 numeric(4,2),
  score_4 numeric(4,2),
  letter_grade text default '',
  is_exempt boolean not null default false,
  is_excluded_from_gpa boolean not null default false,
  in_progress boolean not null default false,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_grade_records_user_sem
  on public.grade_records (user_id, semester_order)
  where deleted_at is null;

-- 7. Semester Summaries (GPA & Điểm rèn luyện tổng kết từng kỳ từ file bảng điểm)
create table if not exists public.semester_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  semester_name text not null,
  semester_order integer not null,
  term_gpa_4 numeric(4,2),
  term_credits numeric(5,1),
  cum_gpa_4 numeric(4,2),
  cum_credits numeric(5,1),
  drl_score numeric(5,1),
  drl_rank text default '',
  cum_drl_score numeric(5,1),
  academic_rank text default '',
  updated_at timestamptz not null default now()
);

-- 8. DRL Activities (Minh chứng ĐRL từ renluyensv.ou.edu.vn & Sự kiện sắp mở)
create table if not exists public.drl_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  semester_key text not null,
  article integer not null check (article >= 1 and article <= 6),
  event_name text not null,
  evidence_detail text default '',
  score numeric(5,1) not null default 0,
  max_score numeric(5,1) not null default 0,
  status text not null default 'earned' check (status in ('earned', 'upcoming')),
  event_type text not null default 'Khác',
  format text not null default 'online' check (format in ('online', 'offline')),
  campus text default 'Online',
  register_deadline timestamptz,
  source_url text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_drl_activities_user_sem
  on public.drl_activities (user_id, semester_key, article)
  where deleted_at is null;

alter table public.grade_records enable row level security;
alter table public.semester_summaries enable row level security;
alter table public.drl_activities enable row level security;

drop policy if exists "Owner full access on grade_records" on public.grade_records;
create policy "Owner full access on grade_records"
  on public.grade_records for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Owner full access on semester_summaries" on public.semester_summaries;
create policy "Owner full access on semester_summaries"
  on public.semester_summaries for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Owner full access on drl_activities" on public.drl_activities;
create policy "Owner full access on drl_activities"
  on public.drl_activities for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- Explicit Grants (đảm bảo service_role & authenticated luôn đủ quyền trên Supabase mới)
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;
grant all on table
  public.tasks,
  public.class_sessions,
  public.push_subscriptions,
  public.sync_logs,
  public.user_settings,
  public.grade_records,
  public.semester_summaries,
  public.drl_activities
to service_role;
grant select, insert, update, delete on table
  public.tasks,
  public.class_sessions,
  public.push_subscriptions,
  public.user_settings,
  public.grade_records,
  public.semester_summaries,
  public.drl_activities
to authenticated;
grant select on table public.sync_logs to authenticated;
