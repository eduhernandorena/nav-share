begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(33);

select has_table('public', 'trips', 'trip owners and bearer-token hashes are stored');
select has_table('public', 'trip_current_locations', 'only the current location is stored');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.trips'::regclass),
  'trip records have row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.trip_current_locations'::regclass),
  'current locations have row-level security enabled'
);
select ok(
  not has_table_privilege('anon', 'public.trips', 'select'),
  'anonymous users cannot read trip records directly'
);
select ok(
  not has_table_privilege('anon', 'public.trip_current_locations', 'select'),
  'anonymous users cannot read current locations directly'
);
select ok(
  not has_column_privilege('authenticated', 'public.trips', 'share_token_hash', 'select'),
  'authenticated owners cannot read stored bearer-token hashes'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.record_trip_location(uuid,uuid,bigint,double precision,double precision)',
    'execute'
  ),
  'anonymous users cannot invoke the location mutation procedure'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.end_trip(uuid,uuid)',
    'execute'
  ),
  'anonymous users cannot invoke the trip-ending procedure'
);
select ok(
  not has_function_privilege('anon', 'public.get_shared_trip(text)', 'execute'),
  'anonymous users cannot bypass the validated public Edge Function'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.record_trip_location(uuid,uuid,bigint,double precision,double precision)',
    'execute'
  ),
  'the Edge Function service role can invoke serialized updates'
);
select ok(
  has_function_privilege('service_role', 'public.end_trip(uuid,uuid)', 'execute'),
  'the Edge Function service role can revoke a trip'
);
select ok(
  has_function_privilege('service_role', 'public.get_shared_trip(text)', 'execute'),
  'the Edge Function service role can read one public trip snapshot'
);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values (
  '10000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'trip-sharing-pgtap@example.invalid',
  '',
  now(),
  '{}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
)
on conflict (id) do nothing;

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values (
  '10000000-0000-4000-8000-000000000002',
  'authenticated',
  'authenticated',
  'trip-sharing-pgtap-other@example.invalid',
  '',
  now(),
  '{}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
)
on conflict (id) do nothing;

insert into public.trips (
  id,
  owner_id,
  origin_latitude,
  origin_longitude,
  destination_latitude,
  destination_longitude,
  share_token_hash
)
values (
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  42.1,
  -71.2,
  43.2,
  -72.3,
  repeat('a', 64)
);

insert into public.trips (
  id,
  owner_id,
  origin_latitude,
  origin_longitude,
  destination_latitude,
  destination_longitude,
  share_token_hash
)
values (
  '20000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000002',
  41.1,
  -70.2,
  44.2,
  -73.3,
  repeat('b', 64)
);

select is(
  public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    4,
    41.4,
    -70.4
  ),
  'updated',
  'first location sequence is accepted'
);
select is(
  public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    4,
    42.4,
    -71.4
  ),
  'ignored',
  'a repeated sequence cannot replace the existing position'
);
select is(
  public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    3,
    42.3,
    -71.3
  ),
  'ignored',
  'an out-of-order sequence never replaces the latest position'
);
select is(
  public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    5,
    42.5,
    -71.5
  ),
  'updated',
  'a newer location sequence is accepted'
);
select is(
  (select sequence from public.trip_current_locations
   where trip_id = '20000000-0000-4000-8000-000000000001'),
  5::bigint,
  'only the highest sequence remains stored'
);
select ok(
  public.get_shared_trip(repeat('c', 64)) is null,
  'an invalid bearer-token hash resolves to no trip'
);
select is(
  public.get_shared_trip(repeat('a', 64)) ->> 'status',
  'active',
  'a valid link returns an active trip snapshot'
);
select is(
  public.get_shared_trip(repeat('a', 64)) #>> '{location,sequence}',
  '5',
  'the shared snapshot contains the current sequence'
);
update public.trip_current_locations
  set recorded_at = clock_timestamp() - interval '31 seconds'
  where trip_id = '20000000-0000-4000-8000-000000000001';
select ok(
  public.get_shared_trip(repeat('a', 64)) -> 'location' = 'null'::jsonb,
  'stale public locations are withheld'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select is(
  (select count(*)::integer from public.trips),
  1,
  'authenticated owners can read only their own trips'
);
select is(
  (select count(*)::integer from public.trip_current_locations),
  1,
  'authenticated owners can read only their own current position'
);
reset role;

select is(
  public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    6,
    42.6,
    -71.6
  ),
  'not_found',
  'a different authenticated owner cannot update the trip'
);
select throws_ok(
  $$select public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    6,
    91,
    0
  )$$,
  '22023',
  'Coordinates are out of range',
  'out-of-range coordinates are rejected'
);
select is(
  public.end_trip(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002'
  ),
  'not_found',
  'a different authenticated owner cannot end the trip'
);
select is(
  public.end_trip(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001'
  ),
  'ended',
  'ending a trip revokes it'
);
select is(
  public.get_shared_trip(repeat('a', 64)),
  jsonb_build_object('status', 'ended'),
  'ended links return only the ended status'
);
select is(
  public.end_trip(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001'
  ),
  'ended',
  'repeated end requests remain idempotently ended'
);
select is(
  public.record_trip_location(
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    6,
    42.6,
    -71.6
  ),
  'ended',
  'ending a trip prevents later location writes'
);
select ok(
  not exists (
    select 1 from public.trip_current_locations
    where trip_id = '20000000-0000-4000-8000-000000000001'
  ),
  'ending clears the stored current position'
);
select ok(
  (select status = 'ended'
      and origin_latitude is null
      and origin_longitude is null
      and destination_latitude is null
      and destination_longitude is null
   from public.trips
   where id = '20000000-0000-4000-8000-000000000001'),
  'ending clears trip coordinates but retains the revocation record'
);

select * from finish();
rollback;
