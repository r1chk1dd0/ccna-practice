-- CCNA Practice Test — Supabase schema (accounts version)
-- Run this in your Supabase project: Dashboard → SQL Editor → New query →
-- paste → Run. Safe to re-run.
--
-- Accounts: the app uses Supabase Auth with USERNAME + password. Classmates
-- never enter or provide an email: the app maps each username to a synthetic
-- address (username@users.ccna-practice.app) for Supabase Auth calls only.
-- Every progress row belongs to one user (user_id) and row-level security
-- means each signed-in classmate can only read/write their OWN rows. The
-- anon key in config.js is safe to publish: without a signed-in user it can
-- access nothing in these tables. NEVER put the service_role key in
-- config.js.
--
-- MIGRATING from the old name-profile schema? The old tables keyed rows by
-- a free-text profile name with open anon policies. This file drops and
-- recreates them keyed by user account instead — old name-profile progress
-- does not carry over (it's practice progress; everyone starts fresh with
-- their account). Existing email-based test accounts also do not carry
-- over to username accounts. If you have never run the old schema, ignore
-- this: the drops below are no-ops.
--
-- One-time Auth setting to check: Dashboard → Authentication → Providers →
-- Email. Turn OFF "Confirm email". This MUST be off: synthetic username
-- addresses cannot receive mail, so confirmation emails can never arrive
-- and classmates would be locked out. Site URL is not needed for auth
-- emails because the app sends none. There is no self-service password
-- reset; the class admin resets passwords in the SQL editor (see README).

drop table if exists public.question_stats  cascade;
drop table if exists public.exam_attempts   cascade;
drop table if exists public.lab_progress    cascade;
drop table if exists public.roadmap_state   cascade;
drop table if exists public.daily_activity  cascade;

create table public.question_stats (
  user_id      uuid        not null default auth.uid()
                 references auth.users (id) on delete cascade,
  profile      text        not null default '',
  qkey         text        not null,
  seen         int         not null default 0,
  correct      int         not null default 0,
  last_correct boolean,
  updated_at   timestamptz not null default now(),
  primary key (user_id, qkey)
);

create table public.exam_attempts (
  id          bigint generated always as identity primary key,
  user_id     uuid        not null default auth.uid()
                references auth.users (id) on delete cascade,
  profile     text        not null default '',
  taken_at    timestamptz not null default now(),
  total       int         not null,
  score       int         not null,
  duration_s  int         not null default 0,
  breakdown   jsonb       not null default '{}'::jsonb
);

create table public.lab_progress (
  user_id     uuid        not null default auth.uid()
                references auth.users (id) on delete cascade,
  profile     text        not null default '',
  lab_id      int         not null,
  best_score  int         not null default 0,
  state       jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (user_id, lab_id)
);

create table public.roadmap_state (
  user_id     uuid        not null default auth.uid()
                references auth.users (id) on delete cascade,
  profile     text        not null default '',
  state       jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (user_id)
);

create table public.daily_activity (
  user_id     uuid        not null default auth.uid()
                references auth.users (id) on delete cascade,
  profile     text        not null default '',
  day         date        not null,
  count       int         not null default 0,
  primary key (user_id, day)
);

alter table public.question_stats enable row level security;
alter table public.exam_attempts  enable row level security;
alter table public.lab_progress   enable row level security;
alter table public.roadmap_state  enable row level security;
alter table public.daily_activity enable row level security;

-- Each signed-in user can only touch their own rows. No anon policies:
-- signed-out requests (anon key alone) get nothing.
create policy "own stats" on public.question_stats
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own exams" on public.exam_attempts
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own labs" on public.lab_progress
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own roadmap" on public.roadmap_state
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own daily" on public.daily_activity
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- ════════════════════════════════════════════════════════════════════
-- ADDITIVE BLOCK: class leaderboard (safe to add to a live project)
-- ════════════════════════════════════════════════════════════════════
-- Everything ABOVE this block drops and recreates the progress tables
-- (first-time setup / migration only — do not re-run it once classmates
-- have progress). Everything BELOW is additive only: it creates one
-- function, public.leaderboard(), and touches no existing data.
-- If your project is already live, do NOT run this whole file again —
-- run supabase/leaderboard.sql on its own instead (same code as below).
--
-- The function only shares, to signed-in users: username, best mock
-- score %, mock exam count, questions answered, accuracy %. No user
-- ids, no emails, no per-question detail. RLS above is unchanged.

create or replace function public.leaderboard()
returns table (
  username           text,
  best_mock_pct      numeric,
  best_mock_total    int,
  best_mock_at       timestamptz,
  exam_count         bigint,
  questions_answered bigint,
  accuracy_pct       numeric,
  is_me              boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with people as (
    select
      u.id,
      coalesce(
        nullif(u.raw_user_meta_data ->> 'username', ''),
        split_part(u.email, '@', 1),
        'student'
      ) as username
    from auth.users u
  ),
  exams as (
    select
      e.user_id,
      count(*) as exam_count
    from public.exam_attempts e
    group by e.user_id
  ),
  best as (
    select distinct on (e.user_id)
      e.user_id,
      round((e.score::numeric / nullif(e.total, 0)) * 100, 1) as best_mock_pct,
      e.total as best_mock_total,
      e.taken_at as best_mock_at
    from public.exam_attempts e
    where e.total > 0
    order by
      e.user_id,
      (e.score::numeric / e.total) desc,  -- best score % first
      e.total desc,                       -- tie: longer exam wins
      e.taken_at asc                      -- tie: who got it first wins
  ),
  activity as (
    select
      q.user_id,
      coalesce(sum(q.seen), 0)    as questions_answered,
      coalesce(sum(q.correct), 0) as questions_correct
    from public.question_stats q
    group by q.user_id
  )
  select
    p.username,
    b.best_mock_pct,
    b.best_mock_total,
    b.best_mock_at,
    coalesce(ex.exam_count, 0) as exam_count,
    coalesce(a.questions_answered, 0) as questions_answered,
    case
      when coalesce(a.questions_answered, 0) > 0
        then round((a.questions_correct::numeric / a.questions_answered) * 100, 1)
      else null
    end as accuracy_pct,
    (p.id = auth.uid()) as is_me
  from people p
  left join exams ex    on ex.user_id = p.id
  left join best b      on b.user_id = p.id
  left join activity a  on a.user_id = p.id
  where coalesce(ex.exam_count, 0) > 0
     or coalesce(a.questions_answered, 0) > 0;
$$;

-- Only signed-in classmates can call it. Nobody signed out, no public access.
revoke all on function public.leaderboard() from public;
revoke all on function public.leaderboard() from anon;
grant execute on function public.leaderboard() to authenticated;
