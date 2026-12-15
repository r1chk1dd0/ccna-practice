-- CCNA Practice Test — class leaderboard (ADDITIVE ONLY, safe to re-run)
--
-- Run this ONCE in your Supabase project:
--   Dashboard → SQL Editor → New query → paste this whole file → Run.
--
-- This file does NOT drop or change any existing table and does NOT touch
-- anyone's progress. It only adds one function, public.leaderboard(),
-- that the app calls to build the class leaderboard.
--
-- What classmates can see through it (signed-in users only):
--   username, best mock exam score %, how many mock exams they took,
--   total questions answered, and overall accuracy %.
-- What it never shares: user ids, email addresses (synthetic or real),
-- per-question answers, lab work, or path progress. Row-level security
-- on the progress tables is unchanged — each person still only reads
-- and writes their own rows directly.
--
-- The function is SECURITY DEFINER so it can add up everyone's totals
-- across the row-level security boundary, but it only returns the safe
-- summary columns above. Signed-out (anon) requests cannot call it.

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
