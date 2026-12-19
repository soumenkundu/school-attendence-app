# Rollcall — teacher attendance portal

A mobile-first attendance portal built with React, TypeScript, Vite, and Supabase. Teachers sign in, explicitly submit check-in and checkout events, and share a one-time device location for each event. PostgreSQL triggers calculate the distance to the configured school and whether each event is within its allowed radius. Location is never tracked in the background.

For production build and live deployment steps, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Run locally

1. Install Node.js 20.19 or later and run `npm install`.
2. Create a Supabase project.
3. In the Supabase SQL Editor, run `supabase/schema.sql`. Replace the sample school name, latitude, longitude, and radius with the actual school details before running it. The sample coordinates are intentionally placeholders; do not leave them unchanged. If the database was already initialized, run the updated schema again to add role policies and checkout columns/triggers. The migration is designed to add these columns without deleting existing check-in records.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project settings. The anon/publishable key is intended for browser use; never put a service-role key in the frontend.
5. In Supabase Authentication settings, choose whether email confirmation should be required. Configure the local and deployed app URLs as allowed redirect URLs.
6. Run `npm run dev`, then open the local address shown in the terminal.

## School-wide attendance access

Every new account has the `teacher` role and can only see its own attendance. To enable the consolidated School overview for a trusted administrator, run this once in the Supabase SQL Editor after that account has signed up, replacing the email:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'admin@your-school.edu');
```

Only admins can see the all-teacher report. It lists teacher names, check-in time, distance, and radius status; exact coordinates are not shown in that report. Admins can still only submit attendance for their own account.

Without Supabase keys, the login view remains available and offers a clearly marked, read-only dashboard preview. Demo check-ins are sample data and are not saved.

## Location and privacy

The browser asks for location only after the teacher taps **Check in for today** or **Check out for today**. Each event stores captured coordinates and browser-reported accuracy; the database sets its timestamp and calculates distance/status. A checkout can only be recorded once against the teacher's open attendance entry. A denied permission, unavailable location, or missing school configuration prevents submission and shows an explanation. Browser geolocation requires HTTPS in production (localhost is allowed during development). The distance is useful for attendance verification, but browser/device location can be inaccurate or spoofed; it is not tamper-proof proof of physical presence.

Use a radius that accounts for the device's reported GPS accuracy, and provide teachers with appropriate notice and a clear attendance policy. Row-level security restricts teachers to their own attendance; the admin role is granted only from the trusted Supabase SQL Editor. School settings are readable to signed-in teachers but not writable from the client; change them only through a trusted administrator path or the Supabase dashboard.

## Scripts

- `npm run dev` — local development server
- `npm run build` — type-check and create production build
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build

## Stack

- React + TypeScript + Vite
- Supabase Auth and Postgres with Row Level Security
- Browser Geolocation API
