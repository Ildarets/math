create table if not exists public.math_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  revision integer not null check (revision > 0)
);

alter table public.math_progress enable row level security;
revoke all on public.math_progress from anon, authenticated;
grant select, insert on public.math_progress to authenticated;
grant update (payload, revision) on public.math_progress to authenticated;

drop policy if exists math_progress_read on public.math_progress;
drop policy if exists math_progress_create on public.math_progress;
drop policy if exists math_progress_update on public.math_progress;
create policy math_progress_read on public.math_progress for select to authenticated
  using ((select auth.uid()) = user_id);
create policy math_progress_create on public.math_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy math_progress_update on public.math_progress for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
