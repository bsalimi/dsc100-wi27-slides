-- Dec 19 2026: each student submits each answer once. The server records when.
-- A submitted answer never changes; the only later change is the time the student first saw
-- the answer or the class results (revealed_at), set once, by the server clock.
-- Run once in the Supabase project's SQL editor (safe to run again). It includes the earlier
-- migrate-2026-12-19-lock.sql, so that file need not be run. schema.sql already includes both.

alter table public.responses add column if not exists revealed_at timestamptz;

-- Students may insert only the answer itself; user_id, email and every time come from the server.
revoke all on public.responses from anon;
revoke insert, update, delete, truncate, references, trigger on public.responses from authenticated;
grant select on public.responses to authenticated;
grant insert (course, quiz_id, kind, answer, correct, detail) on public.responses to authenticated;
-- The one later update: revealed_at, once.
grant update (revealed_at) on public.responses to authenticated;

drop policy if exists responses_update on public.responses;
create policy responses_update on public.responses for update to authenticated
  using (user_id = auth.uid() and revealed_at is null)
  with check (user_id = auth.uid() and revealed_at is not null);

-- Times come from the server clock: created_at on insert (column default), revealed_at and updated_at here.
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  if new.revealed_at is not null and old.revealed_at is null then new.revealed_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists responses_touch on public.responses;
create trigger responses_touch before update on public.responses for each row execute function public.touch_updated_at();

-- class counts: only to instructors and to students who have submitted an answer to that question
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
