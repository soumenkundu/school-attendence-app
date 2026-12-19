# Rollcall — teacher attendance portal

A mobile-first attendance portal built with React, TypeScript, Vite, and Supabase. Teachers sign in, explicitly submit check-in and checkout events, and share a one-time device location for each event. PostgreSQL triggers calculate the distance to the configured school and whether each event is within its allowed radius. Location is never tracked in the background.

For production build and live deployment steps, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Run locally

1. Install Node.js 20.19 or later and run `npm install`.
2. Create a Supabase project.
3. In the Supabase SQL Editor, run `supabase/schema.sql`. In its initial school seed near the end, replace the sample school name, latitude, longitude, and radius with the real first campus values. The sample coordinates are placeholders; do not leave them unchanged. If the database was already initialized, run the updated schema again to migrate the previous single school and add school membership and role policies without deleting existing attendance.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project settings. The anon/publishable key is intended for browser use; never put a service-role key in the frontend.
5. In Supabase Authentication settings, choose whether email confirmation should be required. Configure the local and deployed app URLs as allowed redirect URLs.
6. Run `npm run dev`, then open the local address shown in the terminal.

## Schools and account registration

Each teacher selects an active school during signup. The database stores that school on the teacher profile and assigns the same school to each check-in; both check-in and checkout distances are calculated against that school's own coordinates and radius. Teachers cannot change their school through the client.

The first school is created by the schema seed, allowing the first administrator to register. After promoting that account to `admin`, use the School overview's **Manage schools** form to add more campuses with their name, latitude, longitude, and radius. Those schools then appear in the signup selector.

Existing single-school databases are migrated from `school_settings`; existing teacher profiles and their attendance records are associated with that school. Review the school directory and sample/legacy coordinates after running the updated SQL.

## School-wide attendance access

Every new account has the `teacher` role and can only see its own attendance at its selected school. To enable the consolidated School overview and school creation for a trusted administrator, run this once in the Supabase SQL Editor after that account has signed up, replacing the email:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'admin@your-school.edu');
```

Only admins can see the all-school report or add schools. It lists teacher names, their school, check-in/checkout times, distances, and radius statuses; exact coordinates are not shown in that report. Admins can still only submit attendance for their own account.

Without Supabase keys, the login view remains available and offers a clearly marked, read-only dashboard preview. Demo check-ins are sample data and are not saved.

## Location and privacy

The browser asks for location only after the teacher taps **Check in for today** or **Check out for today**. Each event stores captured coordinates and browser-reported accuracy; the database sets its timestamp and calculates distance/status. A checkout can only be recorded once against the teacher's open attendance entry. A denied permission, unavailable location, or missing school configuration prevents submission and shows an explanation. Browser geolocation requires HTTPS in production (localhost is allowed during development). The distance is useful for attendance verification, but browser/device location can be inaccurate or spoofed; it is not tamper-proof proof of physical presence.

Use a radius that accounts for the device's reported GPS accuracy, and provide teachers with appropriate notice and a clear attendance policy. Row-level security restricts teachers to their own attendance and school membership; the admin role is granted only from the trusted Supabase SQL Editor. School coordinates are not readable through the client API; only promoted admins can add school records.

## Scripts

- `npm run dev` — local development server
- `npm run build` — type-check and create production build
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build

## Stack

- React + TypeScript + Vite
- Supabase Auth and Postgres with Row Level Security
- Browser Geolocation API
