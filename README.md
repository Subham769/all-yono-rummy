# AL YONO RUMMY — Production Platform (Supabase + Express + Vercel)

## Architecture
- **Frontend**: Responsive HTML/CSS/JS with animations, popular-app popup, live search, and **zero secrets** in client code.
- **Backend**: Node.js + Express (`server.js` + Vercel Serverless entry `api/index.js`).
- **Database**: **Supabase PostgreSQL ONLY** (local JSON dev store removed).
- **Admin Panel**: `/admin` protected by a **4-digit PIN** (one-way salted hash + brute-force lockout + `HttpOnly; SameSite=Strict` cookie).
- **SEO**: Single root `sitemap.xml`, `robots.txt`, and `llm.xml` (manual edits reflect live immediately) + SSR homepage & dynamic `/<slug>/index.html` app detail pages with JSON-LD Schema.

## Step 1: Setup Supabase Database (Preserve All 89 Apps + Clicks + PIN)
1. Go to [supabase.com](https://supabase.com) → **New Project**.
2. Open **SQL Editor → New Query**, paste and run `supabase/schema.sql`.
3. Copy **Project URL** & **`service_role` key** (*Project Settings → API*) into your local `.env`:
   ```env
   SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
   ADMIN_PIN=2580
   SESSION_SECRET=your_long_random_secret_min_32_chars
   ```
4. Run this command once to migrate **ALL 89 apps (including `SOURAV`), 18 clicks, 18 click logs, 41 settings, tabs, FAQs, and your exact existing 4-digit PIN** into Supabase:
   ```powershell
   npm run seed
   ```
   *(Alternatively, you can also run `supabase/seed.sql` in SQL Editor.)*

## Step 2: Deploy to Vercel
1. Push this project to a **GitHub** repo (`.env` and `data/live-backup.json` are automatically gitignored!).
2. Go to [vercel.com](https://vercel.com) → **Add New → Project** → Import your GitHub repo.
3. In **Environment Variables**, add:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SESSION_SECRET` (long random string, 48+ chars)
   - `ADMIN_PIN` (4-digit initial PIN fallback)
   - `NODE_ENV` = `production`
4. Leave Framework Preset as **Other** (already configured by `vercel.json`) and click **Deploy**.
5. After deploy, open `https://your-domain.vercel.app/admin` → **SEO & Ranking** → update `Canonical Domain URL` to your live domain!
