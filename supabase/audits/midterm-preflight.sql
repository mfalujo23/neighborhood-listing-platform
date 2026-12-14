-- READ-ONLY hosted schema preflight for the five examination tables.
-- Run as the authorized project owner after confirming the project identity.
-- No application/customer rows, credentials or auth.users records are selected.
-- This checks configuration only. It is not a substitute for real Auth/RLS/API tests.
begin transaction read only;

select current_database() as database_name,
       current_setting('TimeZone') as session_timezone;

select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and c.relname in ('profiles', 'service_categories', 'services',
                   'service_category_mappings', 'bookings')
order by c.relname;

select table_name, column_name, data_type, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('profiles', 'service_categories', 'services',
                     'service_category_mappings', 'bookings')
order by table_name, ordinal_position;

select c.relname as table_name, con.conname as constraint_name,
       con.contype as constraint_type, pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('profiles', 'service_categories', 'services',
                   'service_category_mappings', 'bookings')
order by c.relname, con.conname;

select tablename as table_name, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'service_categories', 'services',
                   'service_category_mappings', 'bookings')
order by tablename, policyname;

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('profiles', 'service_categories', 'services',
                     'service_category_mappings', 'bookings')
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

select to_regclass('supabase_migrations.schema_migrations') is not null
       as migration_history_table_present;

commit;
