# CreatorBot HQ — hosted backend starter

This project serves the 3D CreatorBot dashboard and adds a cloud task queue with AI-generated work.

## What it does
- Hosts the dashboard and backend together.
- Saves tasks in Supabase so they survive browser refreshes.
- Runs a background worker in the hosted Node service.
- Uses the OpenAI API to generate scripts, editing plans, thumbnail concepts, SEO drafts, and analytics suggestions.
- Protects task endpoints with a dashboard token.

## What it does NOT do yet
- It does not automatically edit/render video files.
- It does not upload or publish to YouTube.
- It does not read private YouTube Analytics until you add an authorized YouTube OAuth/API integration.
- The 3D characters are a visual simulation, not live animated AI agents.
- A paid always-on Render instance is needed for continuous worker operation. Free web services can sleep and are not suitable for reliable 24/7 processing.

## Deploy

### 1. Create the Supabase database
1. Create a project at https://supabase.com.
2. Open **SQL Editor**.
3. Paste and run `supabase_schema.sql`.
4. In **Project Settings → API**, copy the Project URL and `service_role` key. The service-role key is secret.

### 2. Deploy to Render
1. Create a GitHub repository and upload the contents of this folder.
2. In Render, choose **New → Blueprint** and select that repository (or create a Node web service using `npm install` and `npm start`).
3. Use an always-on paid instance for the worker. Do not rely on a free sleeping instance for 24/7 work.
4. Add environment variables:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase service_role key
   - `DASHBOARD_TOKEN` = a long random password only you know
   - `OPENAI_API_KEY` = your AI provider API key
   - `OPENAI_MODEL` = `gpt-4.1-mini` (or a model available to your account)
5. Deploy. Open your Render service URL.

### 3. Use the dashboard
When you assign the first task, the dashboard asks for your `DASHBOARD_TOKEN`. Enter the exact value you set in Render. It is kept only in that browser tab session.

## Important security notes
- Never put `SUPABASE_SERVICE_ROLE_KEY` or `OPENAI_API_KEY` in `public/index.html`.
- Do not share your `DASHBOARD_TOKEN`.
- If you expose the token, rotate it in Render.
- This starter uses a single shared dashboard token. For a public product, add proper user accounts and role-based access.

## Troubleshooting
- `Backend not connected`: open `/api/health` on your Render URL and check Render logs.
- `Database is not configured`: verify Supabase URL and service-role key in Render.
- `OPENAI_API_KEY is not configured`: add the key in Render and redeploy.
- Tasks remain queued: check the Render logs, OpenAI billing/limits, and ensure the service is on an always-on instance.
