const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { hashPin } = require('./security');

const SEED_PATH = path.join(__dirname, '..', 'data', 'seed.json');

class Database {
  constructor() {
    this.mode = 'supabase';
    this.supabase = null;
    this.initialized = false;
  }

  async init(env = process.env) {
    if (this.initialized && this.supabase) return;

    const supabaseUrl = (env.SUPABASE_URL || '').trim();
    const supabaseKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const defaultPin = /^\d{4}$/.test(env.ADMIN_PIN || '') ? env.ADMIN_PIN : '2580';

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. ' +
        'Local dev store has been removed — set both variables in .env (local) or Vercel Project Environment Variables.'
      );
    }

    this.mode = 'supabase';
    this.supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await this._ensureSupabasePinHash(defaultPin);
    this.initialized = true;
    console.log('[DB] Connected to Supabase PostgreSQL:', new URL(supabaseUrl).host);
  }

  _requireClient() {
    if (!this.supabase) {
      throw new Error('Database not initialized. Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    }
    return this.supabase;
  }

  async _ensureSupabasePinHash(defaultPin) {
    const sb = this._requireClient();
    const { data, error } = await sb
      .from('admin_config')
      .select('value')
      .eq('key', 'pin_hash')
      .maybeSingle();
    if (error) {
      throw new Error(`Supabase schema check failed (run supabase/schema.sql first): ${error.message}`);
    }
    if (!data || !data.value) {
      await this.setAdminPinHash(hashPin(defaultPin));
      console.log('[DB] Initialized hashed 4-digit admin PIN in Supabase admin_config.');
    }
  }

  // ---------- ADMIN PIN ----------
  async getAdminPinHash() {
    const { data, error } = await this._requireClient()
      .from('admin_config')
      .select('value')
      .eq('key', 'pin_hash')
      .maybeSingle();
    if (error) throw error;
    return data ? data.value : null;
  }

  async setAdminPinHash(newHash) {
    const now = new Date().toISOString();
    const { error } = await this._requireClient()
      .from('admin_config')
      .upsert([
        { key: 'pin_hash', value: newHash, updated_at: now },
        { key: 'pin_updated_at', value: now, updated_at: now },
      ]);
    if (error) throw error;
    return true;
  }

  // ---------- PUBLIC SITE BUNDLE ----------
  async getSiteData() {
    const sb = this._requireClient();
    const [settingsRes, fTabsRes, gTabsRes, faqsRes] = await Promise.all([
      sb.from('site_settings').select('key, value'),
      sb.from('feature_tabs').select('*').order('sort_order', { ascending: true }),
      sb.from('guide_tabs').select('*').order('sort_order', { ascending: true }),
      sb.from('faqs').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    ]);
    if (settingsRes.error) throw settingsRes.error;
    if (fTabsRes.error) throw fTabsRes.error;
    if (gTabsRes.error) throw gTabsRes.error;
    if (faqsRes.error) throw faqsRes.error;

    const settings = {};
    (settingsRes.data || []).forEach((row) => { settings[row.key] = row.value; });
    return {
      settings,
      feature_tabs: fTabsRes.data || [],
      guide_tabs: gTabsRes.data || [],
      faqs: faqsRes.data || [],
    };
  }

  async updateSiteSettings(updates) {
    const now = new Date().toISOString();
    const rows = Object.entries(updates).map(([key, value]) => ({
      key,
      value: String(value ?? ''),
      updated_at: now,
    }));
    const { error } = await this._requireClient().from('site_settings').upsert(rows);
    if (error) throw error;
    return this.getSiteData();
  }

  // ---------- APPS ----------
  // Public site uses order='desc' (newest / highest rank_order FIRST at the TOP).
  // Admin panel uses order='asc' (clean sequential 1, 2, 3... N, newest at the BOTTOM).
  async listApps({ includeInactive = false, category = '', filter = '', search = '', order = 'desc' } = {}) {
    const ascending = order === 'asc';
    let query = this._requireClient()
      .from('apps')
      .select('*')
      .order('rank_order', { ascending });
    if (!includeInactive) query = query.eq('is_active', true);
    const { data, error } = await query;
    if (error) throw error;
    let apps = data || [];

    if (category) {
      const catLow = category.toLowerCase();
      apps = apps.filter((a) => String(a.category || '').toLowerCase() === catLow);
    }
    if (filter === 'new') apps = apps.filter((a) => a.is_new);
    if (filter === 'diwa') apps = apps.filter((a) => a.is_diwa);
    if (filter === 'slider') apps = apps.filter((a) => a.is_slider);
    if (filter === 'top_rated') apps = apps.filter((a) => a.is_top_rated);
    if (filter === 'popup') apps = apps.filter((a) => a.is_popup);
    if (filter === 'high_bonus') apps = [...apps].sort((a, b) => (b.bonus_amount || 0) - (a.bonus_amount || 0));
    if (search) {
      const q = search.toLowerCase().trim();
      apps = apps.filter(
        (a) =>
          String(a.name || '').toLowerCase().includes(q) ||
          String(a.slug || '').toLowerCase().includes(q) ||
          String(a.category || '').toLowerCase().includes(q)
      );
    }
    return apps;
  }

  async getAppBySlug(slug) {
    const sb = this._requireClient();
    const { data, error } = await sb.from('apps').select('*').eq('slug', slug).maybeSingle();
    if (error) throw error;
    if (data) return data;
    const res2 = await sb.from('apps').select('*').eq('detail_page_slug', slug).limit(1).maybeSingle();
    if (res2.error) throw res2.error;
    return res2.data || null;
  }

  async getAppById(id) {
    const { data, error } = await this._requireClient().from('apps').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async getPopupApp() {
    const apps = await this.listApps({ includeInactive: false });
    return apps.find((a) => a.is_popup === true) || apps.find((a) => a.is_top_rated) || apps[0] || null;
  }

  async setPopupApp(id) {
    const sb = this._requireClient();
    const now = new Date().toISOString();
    await sb.from('apps').update({ is_popup: false, updated_at: now }).eq('is_popup', true);
    const { data, error } = await sb
      .from('apps')
      .update({ is_popup: true, is_active: true, updated_at: now })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async createApp(payload) {
    const sb = this._requireClient();
    const now = new Date().toISOString();
    // Auto-assign next sequential number at the END in Admin (max + 1).
    // Main page sorts DESC so this newly added app automatically appears FIRST at the TOP!
    const { data: maxRow } = await sb
      .from('apps')
      .select('rank_order')
      .order('rank_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextRank = maxRow ? (Number(maxRow.rank_order) || 0) + 1 : 1;
    const requestedRank = Number(payload.rank_order);
    const finalRank = Number.isFinite(requestedRank) && requestedRank > 0 && payload._manualRank ? requestedRank : nextRank;

    const normalizedPayload = {
      ...payload,
      detail_page_slug: payload.detail_page_slug || payload.slug,
      rank_order: finalRank,
      is_popup: Boolean(payload.is_popup),
    };
    delete normalizedPayload._manualRank;

    if (normalizedPayload.is_popup) {
      await sb.from('apps').update({ is_popup: false, updated_at: now }).eq('is_popup', true);
    }

    const { data, error } = await sb
      .from('apps')
      .insert([{ ...normalizedPayload, created_at: now, updated_at: now }])
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateApp(id, payload) {
    const sb = this._requireClient();
    const now = new Date().toISOString();
    if (payload.is_popup === true) {
      await sb.from('apps').update({ is_popup: false, updated_at: now }).neq('id', id).eq('is_popup', true);
    }
    const { data, error } = await sb
      .from('apps')
      .update({ ...payload, updated_at: now })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async resequenceAppRanks() {
    const sb = this._requireClient();
    const { data: remaining, error } = await sb
      .from('apps')
      .select('id, rank_order, created_at')
      .order('rank_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw error;
    if (!remaining || !remaining.length) return [];

    const updates = [];
    for (let i = 0; i < remaining.length; i++) {
      const expected = i + 1;
      if (Number(remaining[i].rank_order) !== expected) {
        updates.push({ id: remaining[i].id, rank_order: expected });
      }
    }
    // Batch updates in chunks of 10 for fast execution on serverless
    for (let i = 0; i < updates.length; i += 10) {
      const chunk = updates.slice(i, i + 10);
      const results = await Promise.all(
        chunk.map((u) => sb.from('apps').update({ rank_order: u.rank_order }).eq('id', u.id))
      );
      const failed = results.find((r) => r && r.error);
      if (failed) throw failed.error;
    }
    return this.listApps({ includeInactive: true, order: 'asc' });
  }

  async deleteApp(id) {
    const sb = this._requireClient();
    const { error } = await sb.from('apps').delete().eq('id', id);
    if (error) throw error;
    return this.resequenceAppRanks();
  }

  async recordClick(app, meta = {}) {
    if (!app) return;
    const sb = this._requireClient();
    const now = new Date().toISOString();

    const incrementPromise = (async () => {
      const { error: rpcErr } = await sb.rpc('increment_app_clicks', { target_slug: app.slug });
      if (rpcErr) {
        console.warn('[CLICK] RPC increment_app_clicks failed, using direct update fallback:', rpcErr.message);
        const { data: cur } = await sb.from('apps').select('clicks').eq('id', app.id).maybeSingle();
        const nextClicks = (Number(cur?.clicks) || 0) + 1;
        const { error: updErr } = await sb.from('apps').update({ clicks: nextClicks }).eq('id', app.id);
        if (updErr) console.error('[CLICK] Direct click update failed:', updErr.message);
      }
    })();

    const logPromise = (async () => {
      const { error: logErr } = await sb.from('click_logs').insert([
        {
          app_id: app.id,
          app_slug: app.slug,
          app_name: app.name,
          referrer: String(meta.referrer || '').slice(0, 500),
          user_agent: String(meta.userAgent || '').slice(0, 300),
          clicked_at: now,
        },
      ]);
      if (logErr) console.error('[CLICK] click_logs insert failed:', logErr.message);
    })();

    await Promise.all([incrementPromise, logPromise]);
  }

  // ---------- FEATURE TABS & GUIDE TABS ----------
  async replaceTabs(table, tabs) {
    const allowed = new Set(['feature_tabs', 'guide_tabs']);
    if (!allowed.has(table)) throw new Error('Invalid table');
    const sb = this._requireClient();
    const now = new Date().toISOString();
    const normalized = tabs.map((t, i) => ({
      sort_order: Number(t.sort_order) || i + 1,
      tab_label: String(t.tab_label || '').trim(),
      heading: String(t.heading || '').trim(),
      body: String(t.body || '').trim(),
      updated_at: now,
    }));
    const { error: delErr } = await sb.from(table).delete().not('id', 'is', null);
    if (delErr) throw delErr;
    const { data, error: insErr } = await sb.from(table).insert(normalized).select();
    if (insErr) throw insErr;
    return data;
  }

  // ---------- FAQS ----------
  async listFaqs({ includeInactive = false } = {}) {
    let query = this._requireClient().from('faqs').select('*').order('sort_order', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async createFaq(payload) {
    const now = new Date().toISOString();
    const { data, error } = await this._requireClient()
      .from('faqs')
      .insert([{ ...payload, created_at: now, updated_at: now }])
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateFaq(id, payload) {
    const now = new Date().toISOString();
    const { data, error } = await this._requireClient()
      .from('faqs')
      .update({ ...payload, updated_at: now })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async deleteFaq(id) {
    const { error } = await this._requireClient().from('faqs').delete().eq('id', id);
    if (error) throw error;
    return true;
  }

  // ---------- DASHBOARD STATS ----------
  async getDashboardStats() {
    const sb = this._requireClient();
    const [apps, faqs, clicksRes] = await Promise.all([
      this.listApps({ includeInactive: true, order: 'asc' }),
      this.listFaqs({ includeInactive: true }),
      sb.from('click_logs').select('app_slug, app_name, clicked_at').order('clicked_at', { ascending: false }).limit(15),
    ]);
    const totalClicks = apps.reduce((sum, a) => sum + (Number(a.clicks) || 0), 0);
    const topApps = [...apps].sort((a, b) => (b.clicks || 0) - (a.clicks || 0)).slice(0, 10);
    const popupApp = apps.find((a) => a.is_popup && a.is_active !== false) || apps.find((a) => a.is_active !== false) || null;
    return {
      db_mode: 'supabase',
      total_apps: apps.length,
      active_apps: apps.filter((a) => a.is_active !== false).length,
      new_apps: apps.filter((a) => a.is_new).length,
      diwa_apps: apps.filter((a) => a.is_diwa).length,
      slider_apps: apps.filter((a) => a.is_slider).length,
      popup_app: popupApp
        ? { id: popupApp.id, name: popupApp.name, slug: popupApp.slug, icon_url: popupApp.icon_url, bonus_text: popupApp.bonus_text }
        : null,
      total_faqs: faqs.length,
      total_clicks: totalClicks,
      top_apps: topApps.map((a) => ({
        id: a.id,
        name: a.name,
        slug: a.slug,
        clicks: a.clicks || 0,
        referral_url: a.referral_url,
      })),
      recent_clicks: clicksRes.data || [],
    };
  }

  async exportAll() {
    const [site, apps, faqs] = await Promise.all([
      this.getSiteData(),
      this.listApps({ includeInactive: true }),
      this.listFaqs({ includeInactive: true }),
    ]);
    return {
      exported_at: new Date().toISOString(),
      db_mode: 'supabase',
      site_settings: site.settings,
      apps,
      feature_tabs: site.feature_tabs,
      guide_tabs: site.guide_tabs,
      faqs,
    };
  }

  // ---------- SUPABASE STORAGE (APP ICONS) ----------
  async ensureIconBucket() {
    const sb = this._requireClient();
    const BUCKET = 'app-icons';
    const { data: buckets, error: listErr } = await sb.storage.listBuckets();
    if (listErr) throw listErr;
    const exists = (buckets || []).some((b) => b.name === BUCKET);
    if (!exists) {
      const { error: createErr } = await sb.storage.createBucket(BUCKET, {
        public: true,
        fileSizeLimit: 2097152, // 2 MB
        allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      });
      if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
        throw createErr;
      }
    }
    return BUCKET;
  }

  async uploadAppIcon({ buffer, mimeType, filename = 'icon' }) {
    const sb = this._requireClient();
    const bucket = await this.ensureIconBucket();
    const extMap = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };
    const ext = extMap[mimeType];
    if (!ext) throw new Error('Unsupported image format.');
    const safeBase = String(filename || 'icon')
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'icon';
    const objectPath = `icons/${Date.now()}-${safeBase}.${ext}`;
    const { error: upErr } = await sb.storage.from(bucket).upload(objectPath, buffer, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: false,
    });
    if (upErr) throw upErr;
    const { data } = sb.storage.from(bucket).getPublicUrl(objectPath);
    if (!data || !data.publicUrl) throw new Error('Failed to generate public icon URL.');
    return { url: data.publicUrl, path: objectPath };
  }

  async deleteAppIconByPath(objectPath) {
    const sb = this._requireClient();
    if (!objectPath) return;
    await sb.storage.from('app-icons').remove([objectPath]);
  }

  async resetFromSeed() {
    const sb = this._requireClient();
    const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    const settingsRows = Object.entries(seed.site_settings).map(([key, value]) => ({
      key,
      value: String(value ?? ''),
    }));
    await sb.from('site_settings').upsert(settingsRows);
    await sb.from('apps').upsert(seed.apps, { onConflict: 'slug' });
    await this.replaceTabs('feature_tabs', seed.feature_tabs);
    await this.replaceTabs('guide_tabs', seed.guide_tabs);
    await sb.from('faqs').delete().not('id', 'is', null);
    await sb.from('faqs').insert(seed.faqs.map((f) => ({ ...f, is_active: true })));
    return { ok: true, count: seed.apps.length };
  }
}

module.exports = new Database();
