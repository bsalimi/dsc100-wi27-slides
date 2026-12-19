-- DSC 100 live slides: in-class answers (polls and SQL exercises).
-- Run once in the Supabase SQL editor of the course project.

create table if not exists public.instructors (email text primary key);
insert into public.instructors (email) values ('bsalimi@ucsd.edu') on conflict do nothing;
alter table public.instructors enable row level security;
drop policy if exists instructors_read on public.instructors;
create policy instructors_read on public.instructors for select to authenticated using (true);

create table if not exists public.responses (
  id          bigint generated always as identity primary key,
  course      text not null default 'dsc100-wi27',
  quiz_id     text not null,                       -- e.g. main/l3-natural-q
  kind        text not null check (kind in ('poll', 'sql', 'text', 'exit')),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email       text not null default (auth.jwt() ->> 'email'),
  answer      text not null,                       -- vote, number(s), short answer, exit ticket (JSON), or the submitted SQL
  correct     boolean,                             -- SQL: result matched the expected answer
  detail      jsonb,                               -- SQL: columns, row count
  created_at  timestamptz not null default now(),  -- when the answer was first recorded
  updated_at  timestamptz not null default now(),  -- when the row last changed (only revealed_at can change)
  revealed_at timestamptz,                         -- when its owner first saw the answer or the class results (server time)
  unique (course, quiz_id, user_id)                -- one submission per student per question; it never changes
);

alter table public.responses add column if not exists revealed_at timestamptz;   -- for projects made before Dec 19 2026
alter table public.responses enable row level security;

-- Students (signed in with a ucsd.edu Google account) write only their own answer
drop policy if exists responses_insert on public.responses;
create policy responses_insert on public.responses for insert to authenticated
  with check (user_id = auth.uid() and email = (auth.jwt() ->> 'email') and (auth.jwt() ->> 'email') like '%@ucsd.edu');
-- A submitted answer never changes. The one later update is revealed_at (see the grants below), once.
drop policy if exists responses_update on public.responses;
create policy responses_update on public.responses for update to authenticated
  using (user_id = auth.uid() and revealed_at is null)
  with check (user_id = auth.uid() and revealed_at is not null);
-- Students read their own answers; instructors read everything
drop policy if exists responses_select on public.responses;
create policy responses_select on public.responses for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.instructors i where i.email = auth.jwt() ->> 'email'));

-- Times come from the server clock: created_at on insert (column default), revealed_at and updated_at here.
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  if new.revealed_at is not null and old.revealed_at is null then new.revealed_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists responses_touch on public.responses;
create trigger responses_touch before update on public.responses for each row execute function public.touch_updated_at();

-- Class-wide counts for one question, without names: to instructors, and to students who have recorded an answer to it
create or replace function public.poll_counts(p_course text, p_quiz text)
returns table (answer text, n bigint, correct bigint)
language sql stable security definer set search_path = public as $$
  select case when kind = 'sql' then case when correct then 'correct' else 'not yet' end
              when kind in ('text', 'exit') then 'answers'
              else answer end,
         count(*), count(*) filter (where correct)
  from responses
  where course = p_course and quiz_id = p_quiz
    and (exists (select 1 from responses r where r.course = p_course and r.quiz_id = p_quiz and r.user_id = auth.uid())
         or exists (select 1 from instructors i where i.email = auth.jwt() ->> 'email'))
  group by 1 order by 1
$$;
revoke all on function public.poll_counts(text, text) from public;
grant execute on function public.poll_counts(text, text) to authenticated;

-- The Data API sees only what is granted; row-level security above still decides which rows
grant usage on schema public to anon, authenticated;
revoke all on public.responses from anon;
revoke insert, update, delete, truncate, references, trigger on public.responses from authenticated;
grant select on public.responses to authenticated;
-- students insert only the answer itself; user_id, email and the times come from the server
grant insert (course, quiz_id, kind, answer, correct, detail) on public.responses to authenticated;
grant update (revealed_at) on public.responses to authenticated;
grant select on public.instructors to authenticated;

-- Daily keep-alive: a free Supabase project pauses after about a week with too little activity.
-- .github/workflows/keepalive.yml calls this once a day.
create or replace function public.keepalive() returns timestamptz language sql stable as $$ select now() $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
