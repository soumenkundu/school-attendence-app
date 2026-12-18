# Rollcall — teacher attendance portal

A mobile-first attendance portal built with React, TypeScript, Vite, and Supabase. Teachers sign in, explicitly submit a check-in, and share a one-time device location. A PostgreSQL trigger calculates the distance to the configured school and whether the check-in is within its allowed radius. Location is never tracked in the background.

## Run locally

1. Install Node.js 20.19 or later and run `npm install`.
2. Create a Supabase project.
3. In the Supabase SQL Editor, run `supabase/schema.sql`. Replace the sample school name, latitude, longitude, and radius with the actual school details before running it. The sample coordinates are intentionally placeholders; do not leave them unchanged.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project settings. The anon/publishable key is intended for browser use; never put a service-role key in the frontend.
5. In Supabase Authentication settings, choose whether email confirmation should be required. Configure the local and deployed app URLs as allowed redirect URLs.
6. Run `npm run dev`, then open the local address shown in the terminal.

Without Supabase keys, the login view remains available and offers a clearly marked, read-only dashboard preview. Demo check-ins are sample data and are not saved.

## Location and privacy

The browser asks for location only after the teacher taps **Check in for today**. The app stores the captured coordinates, browser-reported accuracy, server-generated timestamp, and server-calculated distance/status. A denied permission, unavailable location, or missing school configuration prevents submission and shows an explanation. Browser geolocation requires HTTPS in production (localhost is allowed during development). The distance is useful for attendance verification, but browser/device location can be inaccurate or spoofed; it is not tamper-proof proof of physical presence.

Use a radius that accounts for the device's reported GPS accuracy, and provide teachers with appropriate notice and a clear attendance policy. The included row-level security policies restrict each teacher to their own profile and attendance records. School settings are readable to signed-in teachers but not writable from the client; change them only through a trusted administrator path or the Supabase dashboard.

## Scripts

- `npm run dev` — local development server
- `npm run build` — type-check and create production build
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build

## Stack

- React + TypeScript + Vite
- Supabase Auth and Postgres with Row Level Security
- Browser Geolocation API
