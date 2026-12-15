-- Fictional records for the isolated database after backend-fixtures.sql.
insert into public.sponsors
  (id, owner_id, name, approved, active, status, is_active, start_date, end_date,
   target_zip_codes, destination_url)
values
  ('60000000-0000-4000-8000-00000000000a', '55555555-5555-4555-8555-555555555555',
   'Garden A', true, true, 'APPROVED', true, current_date-1, current_date+1,
   array['90032'], 'https://example.com/garden-a'),
  ('60000000-0000-4000-8000-00000000000b', '55555555-5555-4555-8555-555555555555',
   'Garden B', false, false, 'PENDING', false, current_date-1, current_date+1,
   array['90032'], 'https://example.com/garden-b'),
  ('60000000-0000-4000-8000-00000000000c', '55555555-5555-4555-8555-555555555555',
   'Garden C', true, false, 'APPROVED', false, current_date-1, current_date+1,
   array['90032'], 'https://example.com/garden-c');

insert into public.property_sponsors (property_id, sponsor_id, distance_miles)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002', id, 1 from public.sponsors;

insert into public.inquiries (property_id, sender_id, message) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002', '44444444-4444-4444-8444-444444444444',
   'Is a tour available?');
