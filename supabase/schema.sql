-- Run this once in your Supabase project's SQL Editor.
-- Replace the school name, coordinates and radius in the INSERT below.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'teacher' check (role in ('teacher', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists role text not null default 'teacher';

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

create table if not exists public.school_settings (
  id boolean primary key default true check (id),
  school_name text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  allowed_radius_m integer not null default 150 check (allowed_radius_m > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  recorded_at timestamptz not null default now(),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m integer check (accuracy_m is null or accuracy_m >= 0),
  distance_m double precision,
  within_school boolean
);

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
    where id = (select auth.uid()) and role = 'admin'
  );
$$;
revoke all on function public.is_school_admin() from public;
grant execute on function public.is_school_admin() to authenticated;

create or replace function public.create_teacher_profile()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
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
  school public.school_settings%rowtype;
  lat1 double precision;
  lat2 double precision;
  delta_lat double precision;
  delta_lon double precision;
  a double precision;
begin
  select * into school from public.school_settings where id = true;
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

alter table public.profiles enable row level security;
alter table public.school_settings enable row level security;
alter table public.attendance_records enable row level security;

drop policy if exists "Teachers can read their own profile" on public.profiles;
create policy "Teachers can read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "Admins can read teacher profiles" on public.profiles;
create policy "Admins can read teacher profiles" on public.profiles
  for select to authenticated using (public.is_school_admin());

drop policy if exists "Teachers can read school settings" on public.school_settings;
create policy "Teachers can read school settings" on public.school_settings
  for select to authenticated using (true);

drop policy if exists "Teachers can read their own attendance" on public.attendance_records;
create policy "Teachers can read their own attendance" on public.attendance_records
  for select to authenticated using (teacher_id = (select auth.uid()));

drop policy if exists "Admins can read all attendance" on public.attendance_records;
create policy "Admins can read all attendance" on public.attendance_records
  for select to authenticated using (public.is_school_admin());

drop policy if exists "Teachers can submit their own attendance" on public.attendance_records;
create policy "Teachers can submit their own attendance" on public.attendance_records
  for insert to authenticated with check (teacher_id = (select auth.uid()));

grant select on public.profiles, public.school_settings, public.attendance_records to authenticated;
grant insert (latitude, longitude, accuracy_m) on public.attendance_records to authenticated;

-- Add the one school's location. Use the actual campus coordinates; keep radius
-- small enough to verify presence but large enough for normal GPS accuracy.
insert into public.school_settings (id, school_name, latitude, longitude, allowed_radius_m)
values (true, 'Your School Name', 0.000000, 0.000000, 150)
on conflict (id) do update set
  school_name = excluded.school_name,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  allowed_radius_m = excluded.allowed_radius_m,
  updated_at = now();

-- School settings are intentionally not writable by client users. Update them
-- from the Supabase SQL Editor (or a trusted admin-only server endpoint).

-- To grant school overview access, replace the email and run this as an
-- administrator in the Supabase SQL Editor. New accounts remain teachers.
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where email = 'admin@your-school.edu');
