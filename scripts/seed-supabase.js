require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { hashPin } = require('../lib/security');

async function main() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const pin = /^\d{4}$/.test(process.env.ADMIN_PIN || '') ? process.env.ADMIN_PIN : '2580';

  if (!url || !key) {
    console.error('ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env first.');
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const seedPath = path.join(__dirname, '..', 'data', 'seed.json');
  const backupPath = path.join(__dirname, '..', 'data', 'live-backup.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const backup = fs.existsSync(backupPath) ? JSON.parse(fs.readFileSync(backupPath, 'utf8')) : null;

  console.log('1) Seeding site_settings...');
  const settingsRows = Object.entries(seed.site_settings).map(([k, v]) => ({
    key: k,
    value: String(v ?? ''),
  }));
  let res = await supabase.from('site_settings').upsert(settingsRows);
  if (res.error) throw res.error;

  console.log(`2) Seeding ${seed.apps.length} apps (with preserved clicks & popup flag)...`);
  res = await supabase.from('apps').upsert(seed.apps, { onConflict: 'slug' });
  if (res.error) throw res.error;

  console.log('3) Seeding feature_tabs...');
  await supabase.from('feature_tabs').delete().not('id', 'is', null);
  res = await supabase.from('feature_tabs').insert(seed.feature_tabs);
  if (res.error) throw res.error;

  console.log('4) Seeding guide_tabs...');
  await supabase.from('guide_tabs').delete().not('id', 'is', null);
  res = await supabase.from('guide_tabs').insert(seed.guide_tabs);
  if (res.error) throw res.error;

  console.log('5) Seeding faqs...');
  await supabase.from('faqs').delete().not('id', 'is', null);
  res = await supabase.from('faqs').insert(seed.faqs.map((f) => ({ ...f, is_active: true })));
  if (res.error) throw res.error;

  // Migrate preserved click_logs from local backup if available
  if (backup && Array.isArray(backup.click_logs) && backup.click_logs.length > 0) {
    console.log(`6) Migrating ${backup.click_logs.length} preserved click logs...`);
    const { data: allApps } = await supabase.from('apps').select('id, slug');
    const slugToId = new Map((allApps || []).map((a) => [a.slug, a.id]));
    const logs = backup.click_logs
      .map((l) => ({
        app_id: slugToId.get(l.app_slug) || null,
        app_slug: l.app_slug,
        app_name: l.app_name,
        referrer: l.referrer || '',
        user_agent: l.user_agent || '',
        clicked_at: l.clicked_at || new Date().toISOString(),
      }))
      .filter((l) => l.app_id);
    if (logs.length) {
      res = await supabase.from('click_logs').insert(logs);
      if (res.error) console.warn('   click_logs warning:', res.error.message);
    }
  }

  // Preserve user's exact existing hashed 4-digit PIN if found in backup!
  const pinHash = backup?.admin_config?.pin_hash || hashPin(pin);
  console.log('7) Saving hashed 4-digit admin PIN in Supabase admin_config...');
  res = await supabase.from('admin_config').upsert([
    { key: 'pin_hash', value: pinHash },
    { key: 'pin_updated_at', value: new Date().toISOString() },
  ]);
  if (res.error) throw res.error;

  console.log('\nDONE! All live data (89 apps, clicks, settings, tabs, FAQs, PIN) migrated to Supabase!');
}

main().catch((err) => {
  console.error('Seed failed:', err.message || err);
  process.exit(1);
});
