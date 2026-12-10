# VANTYX — Production Deployment Guide (Render + Vercel + Supabase)

This guide deploys VANTYX as a private, single-user standalone PWA with zero Docker overhead:
- **Backend (`backend/`)** -> Render Free Python Web Service
- **Frontend (`frontend/`)** -> Vercel (Next.js 15 App Router)
- **Database, Auth & Private Storage** -> Supabase

---

## 1. Security Pre-Flight — Rotate Secrets Before Going Live

Before deploying to production, rotate any development keys that were shared during setup:

1. **Rotate `SUPABASE_SERVICE_ROLE_KEY`:**
   - Open your Supabase project -> **Project Settings -> API Keys**.
   - Generate/rotate your secret key and copy the new value (never expose it in `frontend/` or commit it to Git).
2. **Rotate `GEMINI_API_KEY`:**
   - Open Google AI Studio -> **API Keys**, create a fresh key for production, and revoke the old development key.
3. **Confirm Single-User Auth Lock:**
   - In Supabase -> **Authentication -> Providers -> Email**, verify **Allow new users to sign up** is **OFF**.
   - Ensure `supabase/schema.sql` and `supabase/seed_staples.sql` have been applied once in the Supabase SQL Editor.

---

## 2. Deploy Backend (`backend/`) to Render

1. Push your latest commit to GitHub (`backend/.env` and `frontend/.env.local` are git-ignored).
2. In the **Render Dashboard**, click **New + -> Web Service** (or **New + -> Blueprint** and set **Blueprint Path** to `backend/render.yaml`, since Render looks for `render.yaml` at the repo root by default).
3. Connect your GitHub repository and configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Instance Type:** `Free`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
4. Under **Environment Variables**, add:
   - `SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = `<your-rotated-supabase-secret-key>`
   - `GEMINI_API_KEY` = `<your-rotated-gemini-api-key>`
   - `FRONTEND_URL` = `http://localhost:3000` *(you will update this to your live Vercel URL in Step 4)*
5. Click **Create Web Service** and wait for the deploy to succeed.
6. Verify the live health endpoint:
   ```text
   GET https://<your-render-service>.onrender.com/health
   -> {"status": "ok", "service": "vantyx-api"}
   ```

---

## 3. Deploy Frontend (`frontend/`) to Vercel

1. In the **Vercel Dashboard**, click **Add New... -> Project** and import your GitHub repository.
2. Configure the project:
   - **Framework Preset:** `Next.js`
   - **Root Directory:** `frontend`
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `<your-supabase-publishable-anon-key>`
   - `NEXT_PUBLIC_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Click **Deploy** and note your production domain (e.g. `https://vantyx.vercel.app`).

---

## 4. Wire CORS & Supabase Auth URLs

1. **Update Render CORS (`FRONTEND_URL`):**
   - Go to Render -> `vantyx-api` -> **Environment**.
   - Set `FRONTEND_URL` to your live Vercel domain (comma-separated origins are supported):
     ```text
     https://vantyx.vercel.app,http://localhost:3000
     ```
   - Save changes to trigger a clean restart.
2. **Update Supabase Auth URL Configuration:**
   - Open Supabase -> **Authentication -> URL Configuration**.
   - Set **Site URL** to `https://vantyx.vercel.app`.
   - Under **Redirect URLs**, add `https://vantyx.vercel.app/**`.
3. Open `https://vantyx.vercel.app/login`, sign in with your owner credentials, and confirm the Today Dashboard loads your calorie/macro targets without an API error. Then open **Coach -> Weekly Check-In** and tap **RUN WEEKLY CHECK-IN** to verify the full Render -> Supabase -> Gemini round trip.
   - If requests fail with a CORS error in the browser console, re-check that `FRONTEND_URL` on Render exactly matches the Vercel origin (scheme included, no trailing slash).
   - Render's free tier sleeps after ~15 minutes idle; the first request after a sleep can take 30-60 seconds.

---

## 5. Install VANTYX as a Standalone PWA on Your Phone

### Android (Chrome)
1. Open `https://vantyx.vercel.app` in **Google Chrome**.
2. Tap the **⋮** menu (top right) -> **Add to Home screen** -> **Install**.
3. Launch **VANTYX** from your home screen for full-screen standalone Stealth Dark mode.

### iOS (Safari)
1. Open `https://vantyx.vercel.app` in **Safari** (must be Safari, not an in-app browser).
2. Tap the **Share** icon (square with upward arrow) at the bottom bar.
3. Scroll down and tap **Add to Home Screen** -> **Add**.
4. Open **VANTYX** from your home screen to run it without Safari chrome.
