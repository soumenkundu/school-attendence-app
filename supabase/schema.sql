-- Run this once in your Supabase project's SQL Editor.
-- Replace the initial school values in the seed block near the end before setup.

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  allowed_radius_m integer not null default 150 check (allowed_radius_m > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'teacher' check (role in ('teacher', 'admin')),
  approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected')),
  school_id uuid references public.schools (id),
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists email text not null default '';
alter table public.profiles
  add column if not exists role text not null default 'teacher';
alter table public.profiles
  add column if not exists approval_status text not null default 'approved';
alter table public.profiles
  add column if not exists school_id uuid references public.schools (id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('teacher', 'admin'));
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_approval_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_approval_status_check
      check (approval_status in ('pending', 'approved', 'rejected'));
  end if;
end;
$$;

update public.profiles profile
set email = auth_user.email
from auth.users auth_user
where profile.id = auth_user.id and profile.email = '';

create table if not exists public.school_settings (
  id boolean primary key default true check (id),
  school_name text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  allowed_radius_m integer not null default 150 check (allowed_radius_m > 0),
  updated_at timestamptz not null default now()
);

-- Migrate the previous single-school configuration without overwriting schools
-- that have already been created. This also handles a prior placeholder seed.
do $$
begin
  if exists (select 1 from public.school_settings where id = true) then
    insert into public.schools (name, latitude, longitude, allowed_radius_m)
    select school_name, latitude, longitude, allowed_radius_m
    from public.school_settings where id = true
    on conflict (name) do nothing;
  end if;
end;
$$;

-- Associate existing staff with the migrated school when possible. New signups
-- are validated by the auth trigger below and cannot omit their school.
update public.profiles
set school_id = (select id from public.schools order by created_at limit 1)
where school_id is null and exists (select 1 from public.schools);

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  school_id uuid references public.schools (id),
  recorded_at timestamptz not null default now(),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m integer check (accuracy_m is null or accuracy_m >= 0),
  distance_m double precision,
  within_school boolean,
  checkout_at timestamptz,
  checkout_latitude double precision,
  checkout_longitude double precision,
  checkout_accuracy_m integer,
  checkout_distance_m double precision,
  checkout_within_school boolean
);

alter table public.attendance_records
  add column if not exists school_id uuid references public.schools (id);

-- Repair an earlier draft migration that seeded a 0,0 placeholder before
-- copying the configured legacy school. Preserve attendance's original school.
do $$
declare
  placeholder_id uuid;
  configured_school_id uuid;
begin
  select id into placeholder_id
  from public.schools
  where name = 'Your School Name' and latitude = 0 and longitude = 0;

  select id into configured_school_id
  from public.schools
  where name = (select school_name from public.school_settings where id = true)
    and name <> 'Your School Name'
  limit 1;

  if placeholder_id is not null and configured_school_id is not null then
    update public.profiles
    set school_id = configured_school_id
    where school_id = placeholder_id;

    update public.attendance_records
    set school_id = configured_school_id
    where school_id = placeholder_id;

    update public.schools set active = false where id = placeholder_id;
  end if;
end;
$$;

update public.attendance_records attendance
set school_id = profile.school_id
from public.profiles profile
where attendance.teacher_id = profile.id and attendance.school_id is null;

alter table public.attendance_records
  add column if not exists checkout_at timestamptz,
  add column if not exists checkout_latitude double precision,
  add column if not exists checkout_longitude double precision,
  add column if not exists checkout_accuracy_m integer,
  add column if not exists checkout_distance_m double precision,
  add column if not exists checkout_within_school boolean;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'attendance_checkout_latitude_check' and conrelid = 'public.attendance_records'::regclass) then
    alter table public.attendance_records add constraint attendance_checkout_latitude_check check (checkout_latitude is null or checkout_latitude between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'attendance_checkout_longitude_check' and conrelid = 'public.attendance_records'::regclass) then
    alter table public.attendance_records add constraint attendance_checkout_longitude_check check (checkout_longitude is null or checkout_longitude between -180 and 180);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'attendance_checkout_accuracy_check' and conrelid = 'public.attendance_records'::regclass) then
    alter table public.attendance_records add constraint attendance_checkout_accuracy_check check (checkout_accuracy_m is null or checkout_accuracy_m >= 0);
  end if;
end;
$$;

create index if not exists attendance_records_teacher_time_idx
  on public.attendance_records (teacher_id, recorded_at desc);

-- RLS policies call this SECURITY DEFINER helper to check the caller's role
-- without granting users permission to update their own profile role.
create or replace function public.is_school_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and approval_status = 'approved'
  );
$$;
revoke all on function public.is_school_admin() from public;
grant execute on function public.is_school_admin() to authenticated;

create or replace function public.is_profile_approved()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and approval_status = 'approved'
  );
$$;
revoke all on function public.is_profile_approved() from public;
grant execute on function public.is_profile_approved() to authenticated;

create or replace function public.set_teacher_approval(
  target_user_id uuid,
  requested_status text
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Only an approved administrator can review accounts.';
  end if;
  if requested_status not in ('approved', 'rejected') then
    raise exception 'Choose approved or rejected as the account status.';
  end if;

  update public.profiles
  set approval_status = requested_status
  where id = target_user_id and role = 'teacher';

  if not found then
    raise exception 'The teacher account could not be found.';
  end if;
end;
$$;
revoke all on function public.set_teacher_approval(uuid, text) from public, anon, authenticated;
grant execute on function public.set_teacher_approval(uuid, text) to authenticated;

create or replace function public.create_teacher_profile()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  selected_school_id uuid;
begin
  begin
    selected_school_id := nullif(new.raw_user_meta_data ->> 'school_id', '')::uuid;
  exception when invalid_text_representation then
    raise exception 'Select a valid school before creating your account.';
  end;
  if selected_school_id is null or not exists (
    select 1 from public.schools where id = selected_school_id and active
  ) then
    raise exception 'Select an active school before creating your account.';
  end if;

  insert into public.profiles (id, full_name, email, school_id, approval_status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    selected_school_id,
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.create_teacher_profile();

create or replace function public.calculate_attendance_distance()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  school public.schools%rowtype;
  selected_school_id uuid;
  account_approval_status text;
  lat1 double precision;
  lat2 double precision;
  delta_lat double precision;
  delta_lon double precision;
  a double precision;
begin
  select profile.school_id, profile.approval_status
  into selected_school_id, account_approval_status
  from public.profiles profile where profile.id = auth.uid();
  if account_approval_status is distinct from 'approved' then
    raise exception 'Your account is awaiting administrator approval.';
  end if;
  if selected_school_id is null then
    raise exception 'Your teacher account is not assigned to a school. Contact an administrator.';
  end if;
  new.school_id := selected_school_id;

  select * into school from public.schools where id = selected_school_id and active;
  if not found then
    raise exception 'School location is not configured. Ask your administrator to finish setup.';
  end if;

  lat1 := radians(new.latitude);
  lat2 := radians(school.latitude);
  delta_lat := radians(school.latitude - new.latitude);
  delta_lon := radians(school.longitude - new.longitude);
  a := sin(delta_lat / 2) ^ 2 + cos(lat1) * cos(lat2) * sin(delta_lon / 2) ^ 2;
  new.distance_m := 6371000 * 2 * asin(sqrt(least(1, greatest(0, a))));
  new.within_school := new.distance_m <= school.allowed_radius_m;
  new.recorded_at := now();
  new.teacher_id := auth.uid();
  return new;
end;
$$;

drop trigger if exists before_attendance_distance on public.attendance_records;
create trigger before_attendance_distance
  before insert on public.attendance_records
  for each row execute procedure public.calculate_attendance_distance();

create or replace function public.calculate_attendance_checkout()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  school public.schools%rowtype;
  lat1 double precision;
  lat2 double precision;
  delta_lat double precision;
  delta_lon double precision;
  a double precision;
begin
  if old.checkout_at is not null then
    raise exception 'This attendance record has already been checked out.';
  end if;
  if new.checkout_latitude is null or new.checkout_longitude is null then
    raise exception 'Checkout location is required.';
  end if;

  select * into school from public.schools where id = old.school_id and active;
  if not found then
    raise exception 'School location is not configured. Ask your administrator to finish setup.';
  end if;

  lat1 := radians(new.checkout_latitude);
  lat2 := radians(school.latitude);
  delta_lat := radians(school.latitude - new.checkout_latitude);
  delta_lon := radians(school.longitude - new.checkout_longitude);
  a := sin(delta_lat / 2) ^ 2 + cos(lat1) * cos(lat2) * sin(delta_lon / 2) ^ 2;
  new.checkout_distance_m := 6371000 * 2 * asin(sqrt(least(1, greatest(0, a))));
  new.checkout_within_school := new.checkout_distance_m <= school.allowed_radius_m;
  new.checkout_at := now();
  return new;
end;
$$;

drop trigger if exists before_attendance_checkout on public.attendance_records;
create trigger before_attendance_checkout
  before update of checkout_latitude, checkout_longitude, checkout_accuracy_m on public.attendance_records
  for each row execute procedure public.calculate_attendance_checkout();

alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.school_settings enable row level security;
alter table public.attendance_records enable row level security;

drop policy if exists "Anyone can list active schools" on public.schools;
create policy "Anyone can list active schools" on public.schools
  for select to anon, authenticated using (active);

drop policy if exists "Admins can read all schools" on public.schools;
create policy "Admins can read all schools" on public.schools
  for select to authenticated using (public.is_school_admin());

drop policy if exists "Admins can create schools" on public.schools;
create policy "Admins can create schools" on public.schools
  for insert to authenticated with check (public.is_school_admin());

drop policy if exists "Teachers can read their own profile" on public.profiles;
create policy "Teachers can read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "Admins can read teacher profiles" on public.profiles;
create policy "Admins can read teacher profiles" on public.profiles
  for select to authenticated using (public.is_school_admin());

drop policy if exists "Teachers can read school settings" on public.school_settings;

drop policy if exists "Teachers can read their own attendance" on public.attendance_records;
create policy "Teachers can read their own attendance" on public.attendance_records
  for select to authenticated using (
    teacher_id = (select auth.uid()) and public.is_profile_approved()
  );

drop policy if exists "Admins can read all attendance" on public.attendance_records;
create policy "Admins can read all attendance" on public.attendance_records
  for select to authenticated using (public.is_school_admin());

drop policy if exists "Teachers can submit their own attendance" on public.attendance_records;
create policy "Teachers can submit their own attendance" on public.attendance_records
  for insert to authenticated with check (
    teacher_id = (select auth.uid()) and public.is_profile_approved()
  );

drop policy if exists "Teachers can check out their own attendance" on public.attendance_records;
create policy "Teachers can check out their own attendance" on public.attendance_records
  for update to authenticated
  using (
    teacher_id = (select auth.uid())
      and checkout_at is null
      and public.is_profile_approved()
  )
  with check (
    teacher_id = (select auth.uid()) and public.is_profile_approved()
  );

grant select on public.profiles, public.school_settings, public.attendance_records to authenticated;
grant insert (latitude, longitude, accuracy_m) on public.attendance_records to authenticated;
grant update (checkout_latitude, checkout_longitude, checkout_accuracy_m) on public.attendance_records to authenticated;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
revoke all on public.schools from public, anon, authenticated;
revoke all on public.school_settings from public, anon, authenticated;
grant select (id, name, active) on public.schools to anon;
grant select (id, name, allowed_radius_m, active) on public.schools to authenticated;
grant insert (name, latitude, longitude, allowed_radius_m) on public.schools to authenticated;

-- First-school seed: use the actual campus coordinates; keep radius small
-- enough to verify presence but large enough for normal GPS accuracy. Existing
-- migrated school rows are not overwritten by this seed.
insert into public.school_settings (id, school_name, latitude, longitude, allowed_radius_m)
values (true, 'Your School Name', 0.000000, 0.000000, 150)
on conflict (id) do nothing;

insert into public.schools (name, latitude, longitude, allowed_radius_m)
select school_name, latitude, longitude, allowed_radius_m
from public.school_settings where id = true
on conflict (name) do nothing;

update public.profiles
set school_id = (select id from public.schools order by created_at limit 1)
where school_id is null and exists (select 1 from public.schools);

update public.attendance_records attendance
set school_id = profile.school_id
from public.profiles profile
where attendance.teacher_id = profile.id and attendance.school_id is null;

-- Legacy school_settings is retained for migration only and is inaccessible
-- through the client API. School coordinates are managed through trusted SQL
-- or inserted by promoted admins, not exposed to teachers.

-- To grant school overview and approval access, replace the email and run this
-- as a trusted operator in the Supabase SQL Editor. New accounts remain teachers.
-- update public.profiles set role = 'admin', approval_status = 'approved'
-- where id = (select id from auth.users where email = 'admin@your-school.edu');
