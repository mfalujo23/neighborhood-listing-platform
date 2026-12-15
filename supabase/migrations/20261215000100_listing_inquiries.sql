begin;

-- Keep the original keys and deletion rules on both fresh and existing tables.
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (length(message) between 1 and 2000 and message ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

alter table public.inquiries enable row level security;
revoke all on public.inquiries from public, anon, authenticated, service_role;
grant select on public.inquiries to authenticated;
grant insert (property_id, sender_id, message) on public.inquiries to authenticated;
grant select, insert, update, delete on public.inquiries to service_role;

-- Stop for review if a different permissive policy could expose private messages.
do $$
begin
  if exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'inquiries'
      and policyname not in ('inquiry_participants_read', 'inquiry_sender_insert')
  ) then
    raise exception 'Review existing inquiry policies first';
  end if;
end $$;

drop policy if exists inquiry_participants_read on public.inquiries;
create policy inquiry_participants_read on public.inquiries
  for select to authenticated using (
    sender_id = (select auth.uid()) or exists (
      select 1 from public.properties p
      where p.id = property_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists inquiry_sender_insert on public.inquiries;
create policy inquiry_sender_insert on public.inquiries
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and length(message) between 1 and 2000
    and message ~ '[^[:space:]]' and exists (
      select 1 from public.properties p where p.id = property_id and p.approved
    )
  );

commit;
