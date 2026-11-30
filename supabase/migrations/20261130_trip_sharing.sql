create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  origin_latitude double precision,
  origin_longitude double precision,
  destination_latitude double precision,
  destination_longitude double precision,
  share_token_hash text not null unique
    check (share_token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'active'
    check (status in ('active', 'ended')),
  created_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  constraint trips_coordinates_match_status check (
    (
      status = 'active'
      and origin_latitude is not null
      and origin_longitude is not null
      and destination_latitude is not null
      and destination_longitude is not null
      and origin_latitude between -90 and 90
      and origin_longitude between -180 and 180
      and destination_latitude between -90 and 90
      and destination_longitude between -180 and 180
      and ended_at is null
    )
    or (
      status = 'ended'
      and origin_latitude is null
      and origin_longitude is null
      and destination_latitude is null
      and destination_longitude is null
      and ended_at is not null
    )
  )
);

create index trips_owner_created_at_idx
  on public.trips (owner_id, created_at desc);

create table public.trip_current_locations (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  latitude double precision not null
    check (latitude between -90 and 90),
  longitude double precision not null
    check (longitude between -180 and 180),
  sequence bigint not null check (sequence > 0),
  recorded_at timestamptz not null default clock_timestamp()
);

alter table public.trips enable row level security;
alter table public.trip_current_locations enable row level security;

create policy trips_select_own
  on public.trips
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

create policy trip_current_locations_select_own
  on public.trip_current_locations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.trips
      where public.trips.id = trip_current_locations.trip_id
        and public.trips.owner_id = (select auth.uid())
    )
  );

revoke all on public.trips, public.trip_current_locations from public, anon, authenticated;
grant select (
  id,
  owner_id,
  origin_latitude,
  origin_longitude,
  destination_latitude,
  destination_longitude,
  status,
  created_at,
  ended_at
) on public.trips to authenticated;
grant select on public.trip_current_locations to authenticated;
grant all on public.trips, public.trip_current_locations to service_role;

create function public.record_trip_location(
  p_trip_id uuid,
  p_owner_id uuid,
  p_sequence bigint,
  p_latitude double precision,
  p_longitude double precision
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_status text;
begin
  if p_sequence is null or p_sequence < 1 then
    raise exception using
      errcode = '22023',
      message = 'Location sequence must be a positive integer';
  end if;

  if p_latitude is null or p_latitude < -90 or p_latitude > 90
    or p_longitude is null or p_longitude < -180 or p_longitude > 180 then
    raise exception using
      errcode = '22023',
      message = 'Coordinates are out of range';
  end if;

  select owner_id, status
    into v_owner_id, v_status
    from public.trips
    where id = p_trip_id
    for update;

  if not found or v_owner_id <> p_owner_id then
    return 'not_found';
  end if;

  if v_status <> 'active' then
    return 'ended';
  end if;

  insert into public.trip_current_locations (
    trip_id,
    latitude,
    longitude,
    sequence,
    recorded_at
  )
  values (
    p_trip_id,
    p_latitude,
    p_longitude,
    p_sequence,
    clock_timestamp()
  )
  on conflict (trip_id) do update
    set latitude = excluded.latitude,
        longitude = excluded.longitude,
        sequence = excluded.sequence,
        recorded_at = excluded.recorded_at
    where public.trip_current_locations.sequence < excluded.sequence;

  if found then
    return 'updated';
  end if;

  return 'ignored';
end;
$$;

create function public.end_trip(
  p_trip_id uuid,
  p_owner_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_status text;
begin
  select owner_id, status
    into v_owner_id, v_status
    from public.trips
    where id = p_trip_id
    for update;

  if not found or v_owner_id <> p_owner_id then
    return 'not_found';
  end if;

  if v_status = 'ended' then
    return 'ended';
  end if;

  update public.trips
    set status = 'ended',
        origin_latitude = null,
        origin_longitude = null,
        destination_latitude = null,
        destination_longitude = null,
        ended_at = clock_timestamp()
    where id = p_trip_id;

  delete from public.trip_current_locations
    where trip_id = p_trip_id;

  return 'ended';
end;
$$;

create function public.get_shared_trip(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip public.trips%rowtype;
  v_location public.trip_current_locations%rowtype;
  v_now timestamptz;
  v_shared_location jsonb := null;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select *
    into v_trip
    from public.trips
    where share_token_hash = p_token_hash
    for share;

  if not found then
    return null;
  end if;

  if v_trip.status = 'ended' then
    return jsonb_build_object('status', 'ended');
  end if;

  v_now := clock_timestamp();
  select *
    into v_location
    from public.trip_current_locations
    where trip_id = v_trip.id;

  if found
    and v_location.recorded_at <= v_now
    and v_location.recorded_at >= v_now - interval '30 seconds' then
    v_shared_location := jsonb_build_object(
      'coordinates',
      jsonb_build_object(
        'latitude', v_location.latitude,
        'longitude', v_location.longitude
      ),
      'recordedAt', v_location.recorded_at,
      'sequence', v_location.sequence
    );
  end if;

  return jsonb_build_object(
    'status', 'active',
    'tripId', v_trip.id,
    'origin', jsonb_build_object(
      'latitude', v_trip.origin_latitude,
      'longitude', v_trip.origin_longitude
    ),
    'destination', jsonb_build_object(
      'latitude', v_trip.destination_latitude,
      'longitude', v_trip.destination_longitude
    ),
    'location', v_shared_location
  );
end;
$$;

revoke all on function public.record_trip_location(uuid, uuid, bigint, double precision, double precision)
  from public, anon, authenticated;
revoke all on function public.end_trip(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.get_shared_trip(text)
  from public, anon, authenticated;
grant execute on function public.record_trip_location(uuid, uuid, bigint, double precision, double precision)
  to service_role;
grant execute on function public.end_trip(uuid, uuid)
  to service_role;
grant execute on function public.get_shared_trip(text)
  to service_role;
