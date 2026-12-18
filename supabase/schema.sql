-- =====================================================================
-- AL YONO RUMMY - SUPABASE POSTGRESQL SCHEMA
-- Run this SQL in Supabase Dashboard -> SQL Editor -> New Query
-- =====================================================================

-- Enable pgcrypto for UUID generation
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. APPS TABLE (Referral-link based — NO APK file storage)
CREATE TABLE IF NOT EXISTS public.apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  rank_order INTEGER NOT NULL DEFAULT 1,
  icon_url TEXT NOT NULL DEFAULT 'assets/images/logo.jpeg',
  bonus_text TEXT NOT NULL DEFAULT '🎁 Sign Up Bonus ₹45',
  bonus_amount INTEGER NOT NULL DEFAULT 45,
  min_withdrawal TEXT NOT NULL DEFAULT 'Min Withdrawal ₹100',
  min_withdrawal_amount INTEGER NOT NULL DEFAULT 100,
  referral_url TEXT NOT NULL,
  detail_page_slug TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Rummy',
  players_count TEXT NOT NULL DEFAULT '150.0K',
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.5,
  description TEXT NOT NULL DEFAULT '',
  is_new BOOLEAN NOT NULL DEFAULT FALSE,
  is_diwa BOOLEAN NOT NULL DEFAULT FALSE,
  is_slider BOOLEAN NOT NULL DEFAULT FALSE,
  is_top_rated BOOLEAN NOT NULL DEFAULT FALSE,
  is_popup BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  clicks INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_apps_rank ON public.apps(rank_order ASC);
CREATE INDEX IF NOT EXISTS idx_apps_active ON public.apps(is_active);
CREATE INDEX IF NOT EXISTS idx_apps_category ON public.apps(category);
CREATE INDEX IF NOT EXISTS idx_apps_popup ON public.apps(is_popup) WHERE is_popup = TRUE;

-- Migration helper for existing Supabase tables:
ALTER TABLE public.apps ADD COLUMN IF NOT EXISTS is_popup BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. SITE SETTINGS (Key-Value JSON/Text store for all editable site copy)
CREATE TABLE IF NOT EXISTS public.site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. FEATURE TABS (Dark emerald neon 4 tabs on homepage)
CREATE TABLE IF NOT EXISTS public.feature_tabs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order INTEGER NOT NULL DEFAULT 1,
  tab_label TEXT NOT NULL,
  heading TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. PLAYER GUIDE TABS (Start Smart section on homepage)
CREATE TABLE IF NOT EXISTS public.guide_tabs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order INTEGER NOT NULL DEFAULT 1,
  tab_label TEXT NOT NULL,
  heading TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. FAQS TABLE
CREATE TABLE IF NOT EXISTS public.faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order INTEGER NOT NULL DEFAULT 1,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. ADMIN CONFIG TABLE (Stores scrypt-hashed 4-digit PIN — NEVER plaintext!)
CREATE TABLE IF NOT EXISTS public.admin_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. CLICK LOGS (Analytics when users click referral download links)
CREATE TABLE IF NOT EXISTS public.click_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID REFERENCES public.apps(id) ON DELETE CASCADE,
  app_slug TEXT NOT NULL,
  app_name TEXT NOT NULL,
  referrer TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  clicked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_click_logs_app ON public.click_logs(app_slug, clicked_at DESC);

-- Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_apps_updated_at ON public.apps;
CREATE TRIGGER trg_apps_updated_at BEFORE UPDATE ON public.apps
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON public.site_settings;
CREATE TRIGGER trg_site_settings_updated_at BEFORE UPDATE ON public.site_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_faqs_updated_at ON public.faqs;
CREATE TRIGGER trg_faqs_updated_at BEFORE UPDATE ON public.faqs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Helper RPC to atomically increment referral clicks
CREATE OR REPLACE FUNCTION public.increment_app_clicks(target_slug TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE public.apps
  SET clicks = clicks + 1
  WHERE slug = target_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================================
-- ROW LEVEL SECURITY (RLS)
-- ZERO direct public/anon access! Only backend service_role can read/write.
-- =====================================================================
ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_tabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guide_tabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.click_logs ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke direct access from anon/authenticated roles (all traffic goes through backend API)
REVOKE ALL ON public.apps FROM anon, authenticated;
REVOKE ALL ON public.site_settings FROM anon, authenticated;
REVOKE ALL ON public.feature_tabs FROM anon, authenticated;
REVOKE ALL ON public.guide_tabs FROM anon, authenticated;
REVOKE ALL ON public.faqs FROM anon, authenticated;
REVOKE ALL ON public.admin_config FROM anon, authenticated;
REVOKE ALL ON public.click_logs FROM anon, authenticated;

-- Explicitly grant full backend access to service_role (required for sb_secret_ keys)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_app_clicks(TEXT) TO service_role;
