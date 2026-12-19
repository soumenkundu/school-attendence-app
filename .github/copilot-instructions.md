# Rollcall project notes

- Frontend: React + TypeScript + Vite. Keep the interface responsive and designed mobile-first.
- Backend: Supabase Auth and Postgres. Never place the service-role key in client code or environment variables prefixed with `VITE_`.
- Check-in and checkout locations are captured only after their explicit user actions and one-time browser geolocation permission.
- Distance and within-radius status are calculated by the database trigger in `supabase/schema.sql`; do not trust a client-provided distance.
- Keep row-level security enabled. Teachers see only their own attendance and are bound to their selected school. School-wide attendance/profile reads and school creation are reserved for explicitly promoted admins; never expose school coordinates to teachers.
- Run `npm run build` and `npm run lint` after application changes.
