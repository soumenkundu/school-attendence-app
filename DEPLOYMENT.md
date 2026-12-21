# Build and live deployment guide

This project is a static React + Vite web app. Authentication, database, and storage are handled by Supabase; the live app needs a static hosting provider, not a separate Node.js application server. Vercel is the simplest option in this guide. Nginx instructions are included for a Linux VPS.

## 1. Prepare Supabase for production

1. In Supabase, open the project's SQL Editor and run `supabase/schema.sql`.
2. Before running the schema for a new project, replace the first-school seed's example name, coordinates, and radius with the real campus values. Do not deploy with the example `0, 0` coordinates. For an existing installation, the previous `school_settings` record is migrated to the new school table and existing staff/attendance are associated with it.
3. In Project Settings → API, copy the Project URL and the publishable/anon key. The URL must be the project root, such as `https://<project-ref>.supabase.co`; do not append `/rest/v1` or `/auth/v1`.
4. In Authentication → URL Configuration, set **Site URL** to the final production origin (for example `https://attendance.example.edu`). Add the production origin and any required preview or localhost URLs to **Redirect URLs**. Do not add a trailing wildcard unless it is needed and supported by your Supabase configuration.
5. For administrator approval instead of email verification, open Authentication → Providers → Email and turn **Confirm email** off. Signups then create a signed-in pending account; app access and attendance operations remain blocked until an administrator approves it. Configure SMTP separately if password recovery or other email features are needed.
6. After the designated administrator has signed up, promote and approve only that account using the admin SQL from `README.md`. This SQL step bootstraps the first administrator; pending users cannot approve themselves. Do not give teachers admin access.

## 2. Build and test locally

Use Node.js 20.19 or later. From the project root:

```sh
npm ci
cp .env.example .env.local
```

Edit `.env.local` and set:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<supabase-publishable-or-anon-key>
```

Only the browser-safe publishable/anon key belongs here. Never use a Supabase `service_role` or secret key in a `VITE_` variable, the frontend, or source control. `.env.local` is ignored by Git.

Then run:

```sh
npm run lint
npm run build
npm run preview
```

Vite writes the production-ready site to `dist/`. The preview server is for local testing, not public production hosting.

## 3. Deploy to Vercel (recommended)

1. Push the project to a private GitHub, GitLab, or Bitbucket repository.
2. In Vercel, import that repository and select the project root.
3. Use these project settings:
   - Framework preset: **Vite** (or Other)
   - Install command: `npm ci`
   - Build command: `npm run build`
   - Output directory: `dist`
4. In Vercel Project Settings → Environment Variables, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production. Add Preview values only if preview deployments should use the Supabase project. Do not enter the service-role key.
5. Deploy. Attach a custom domain if desired and enable HTTPS; Vercel provides HTTPS for its hosted domains.
6. Copy the final production origin into Supabase Authentication → URL Configuration as the **Site URL** and an allowed **Redirect URL**. Redeploy if you changed build environment variables; Vite reads them at build time.

Vercel automatically builds a new deployment when changes are pushed to the connected branch. Promote a preview deployment to production only after checking the preview and its environment configuration.

## 4. Deploy to a Linux VPS with Nginx (alternative)

Build the app locally or in CI with `npm ci && npm run build`, then copy the contents of `dist/` to a web root such as `/var/www/rollcall`. Configure Nginx to serve the static files and send unmatched routes to `index.html` (required for client-side routing):

```nginx
server {
    listen 80;
    server_name attendance.example.edu;
    root /var/www/rollcall;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Configure DNS for the domain, enable TLS/HTTPS with your server's certificate automation, and redirect HTTP to HTTPS. Geolocation will not work on an ordinary non-localhost HTTP origin. Set the two `VITE_` variables in the build environment before running `npm run build`; they are baked into the static bundle. Do not copy `.env.local` to a public web root. For future releases, rebuild and replace the `dist/` contents, then reload Nginx if its configuration changed.

## 5. Production verification checklist

- The home page loads on a phone-sized screen and uses HTTPS.
- A teacher can sign up without an email-confirmation link and sees the pending-approval screen until an administrator approves the account.
- An approved admin can approve or decline pending teacher requests; only approved accounts can read or submit attendance.
- The teacher can submit check-in and checkout; the browser asks for location only after each explicit action.
- Check-in and checkout timestamps, distances, and radius statuses appear in the teacher's history and are calculated by the database.
- A regular teacher cannot read other teachers' records or see the School overview.
- A teacher account is registered with the intended school, and its attendance distances use that school's location and radius.
- The promoted admin can add schools and view the consolidated school report, including both check-in and checkout information.
- The deployed app uses the intended Supabase project and school coordinates; no placeholder coordinates or service-role credentials are present.
- The browser console and Supabase logs show no failed API/auth requests.

## Updating the deployment

Commit and push code changes to the deployment branch. Check that the production environment variables are set, then let the host run the build. If a database/schema change is included, apply the reviewed SQL migration in Supabase before releasing the frontend that depends on it. Keep a known-good deployment available for rollback.
