-- Dec 19 2026: an answer is final once its owner has seen the answer or the class results.
-- Run once in the Supabase project's SQL editor (safe to run again). schema.sql already includes it for new projects.

-- when the student first saw the answer or the class results for this question (NULL: not yet)
alter table public.responses add column if not exists revealed_at timestamptz;

-- a student may change an answer only until revealed_at is set
drop policy if exists responses_update on public.responses;
create policy responses_update on public.responses for update to authenticated
  using (user_id = auth.uid() and revealed_at is null)
  with check (user_id = auth.uid() and email = (auth.jwt() ->> 'email'));

-- class counts: only to instructors and to students who have recorded an answer to that question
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
