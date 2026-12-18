const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..');
const ROBOTS_PATH = path.join(ROOT_DIR, 'robots.txt');
const SITEMAP_PATH = path.join(ROOT_DIR, 'sitemap.xml');
const LLM_PATH = path.join(ROOT_DIR, 'llm.xml');
const IS_READONLY_FS = process.env.VERCEL === '1';

function escXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getBaseUrl(settings, req = null) {
  const configured = String(settings?.site_url || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(configured)) return configured;
  if (req) {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    return `${proto}://${req.get('host')}`;
  }
  return 'https://alyonorummy.com';
}

function generateRobotsTxt(settings, req = null) {
  const baseUrl = getBaseUrl(settings, req);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /llm.xml',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api/',
    'Disallow: /go/',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    `LLM-Map: ${baseUrl}/llm.xml`,
    '',
  ].join('\n');
}

function generateSitemapXml(settings, apps = [], req = null) {
  const baseUrl = getBaseUrl(settings, req);
  const today = new Date().toISOString().split('T')[0];

  const urls = [
    { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0', lastmod: today },
    { loc: `${baseUrl}/new-apps/`, changefreq: 'daily', priority: '0.9', lastmod: today },
    { loc: `${baseUrl}/all-diwa-rummy/`, changefreq: 'daily', priority: '0.9', lastmod: today },
    { loc: `${baseUrl}/contact-us-2/`, changefreq: 'monthly', priority: '0.5', lastmod: today },
    { loc: `${baseUrl}/disclaimer/`, changefreq: 'monthly', priority: '0.5', lastmod: today },
    { loc: `${baseUrl}/llm.xml`, changefreq: 'daily', priority: '0.6', lastmod: today },
  ];

  const seen = new Set(urls.map((u) => u.loc));
  apps.forEach((a) => {
    const slug = a.detail_page_slug || a.slug;
    if (!slug) return;
    const loc = `${baseUrl}/${encodeURIComponent(slug)}/index.html`;
    if (!seen.has(loc)) {
      seen.add(loc);
      const lm = (a.updated_at || '').split('T')[0] || today;
      urls.push({
        loc,
        changefreq: a.is_new ? 'daily' : 'weekly',
        priority: a.is_new || a.is_top_rated || a.is_popup ? '0.8' : '0.7',
        lastmod: lm,
      });
    }
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url>\n    <loc>${escXml(u.loc)}</loc>\n    <lastmod>${escXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    ),
    '</urlset>',
    '',
  ].join('\n');
}

function generateLlmXml(siteData, apps = [], req = null) {
  const s = siteData?.settings || {};
  const faqs = siteData?.faqs || [];
  const baseUrl = getBaseUrl(s, req);
  const now = new Date().toISOString();

  const hubs = [
    { name: 'Home - All Yono Rummy Apps', url: `${baseUrl}/`, desc: 'Complete ranked directory of Yono Rummy, Diwa Rummy, and Indian rummy apps with bonus offers.' },
    { name: 'New Rummy Apps', url: `${baseUrl}/new-apps/`, desc: 'Latest newly launched Yono & Rummy apps with welcome bonuses.' },
    { name: 'All Diwa Rummy Apps', url: `${baseUrl}/all-diwa-rummy/`, desc: 'Full listing of Diwa series apps (Diwa 777, Diwa Spin, Diwa Ace, Diwa Wow, etc.).' },
    { name: 'Contact Us', url: `${baseUrl}/contact-us-2/`, desc: 'Platform contact details and application support notice.' },
    { name: 'About & Disclaimer', url: `${baseUrl}/disclaimer/`, desc: 'Legal disclaimer, banned states notice, and 18+ responsible gaming information.' },
  ];

  const appXml = apps.map((a) => {
    const slug = a.detail_page_slug || a.slug;
    const pageUrl = `${baseUrl}/${encodeURIComponent(slug)}/index.html`;
    return [
      '    <app>',
      `      <rank>${Number(a.rank_order) || 1}</rank>`,
      `      <name>${escXml(a.name)}</name>`,
      `      <slug>${escXml(a.slug)}</slug>`,
      `      <category>${escXml(a.category || 'Rummy')}</category>`,
      `      <bonus>${escXml(a.bonus_text || '')}</bonus>`,
      `      <min_withdrawal>${escXml(a.min_withdrawal || '')}</min_withdrawal>`,
      `      <rating>${escXml(a.rating || '4.5')}</rating>`,
      `      <is_new>${a.is_new ? 'true' : 'false'}</is_new>`,
      `      <is_diwa>${a.is_diwa ? 'true' : 'false'}</is_diwa>`,
      `      <detail_url>${escXml(pageUrl)}</detail_url>`,
      `      <referral_url>${escXml(a.referral_url || '')}</referral_url>`,
      `      <summary>${escXml(a.description || '')}</summary>`,
      '    </app>',
    ].join('\n');
  }).join('\n');

  const faqXml = faqs.map((f) => [
    '    <faq>',
    `      <question>${escXml(f.question)}</question>`,
    `      <answer>${escXml(f.answer)}</answer>`,
    '    </faq>',
  ].join('\n')).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<llm-index version="1.0">',
    '  <site>',
    `    <name>${escXml(s.brand_name || 'AL YONO RUMMY')}</name>`,
    `    <title>${escXml(s.site_title || '')}</title>`,
    `    <url>${escXml(baseUrl + '/')}</url>`,
    `    <sitemap>${escXml(baseUrl + '/sitemap.xml')}</sitemap>`,
    `    <robots>${escXml(baseUrl + '/robots.txt')}</robots>`,
    `    <description>${escXml(s.meta_description || '')}</description>`,
    `    <keywords>${escXml(s.seo_keywords || '')}</keywords>`,
    `    <telegram>${escXml(s.telegram_url || '')}</telegram>`,
    `    <updated_at>${escXml(now)}</updated_at>`,
    '    <eligibility>18+ only. Informational listing platform; no APK files hosted.</eligibility>',
    '    <disclaimer>' + escXml(s.legal_disclaimer_body || '') + '</disclaimer>',
    '  </site>',
    '  <hubs>',
    ...hubs.map((h) => `    <hub>\n      <name>${escXml(h.name)}</name>\n      <url>${escXml(h.url)}</url>\n      <description>${escXml(h.desc)}</description>\n    </hub>`),
    '  </hubs>',
    `  <apps count="${apps.length}">`,
    appXml,
    '  </apps>',
    `  <faqs count="${faqs.length}">`,
    faqXml,
    '  </faqs>',
    '</llm-index>',
    '',
  ].join('\n');
}

// Create missing files ONLY — NEVER overwrite manual edits in robots.txt, sitemap.xml, or llm.xml!
async function ensureSeoFilesExist(db) {
  if (IS_READONLY_FS) return;
  try {
    const [site, apps] = await Promise.all([db.getSiteData(), db.listApps({ includeInactive: false })]);
    if (!fs.existsSync(ROBOTS_PATH)) {
      fs.writeFileSync(ROBOTS_PATH, generateRobotsTxt(site.settings), 'utf8');
      console.log('[SEO] Created robots.txt');
    }
    if (!fs.existsSync(SITEMAP_PATH)) {
      fs.writeFileSync(SITEMAP_PATH, generateSitemapXml(site.settings, apps), 'utf8');
      console.log('[SEO] Created sitemap.xml');
    }
    if (!fs.existsSync(LLM_PATH)) {
      fs.writeFileSync(LLM_PATH, generateLlmXml(site, apps), 'utf8');
      console.log('[SEO] Created llm.xml');
    }
  } catch (err) {
    console.warn('[SEO] Failed ensuring SEO files:', err.message);
  }
}

// Non-destructive append: adds a newly created app's URL into sitemap.xml WITHOUT erasing manual edits
function appendAppToSitemap(settings, app) {
  if (IS_READONLY_FS || !app || !fs.existsSync(SITEMAP_PATH)) return;
  try {
    const baseUrl = getBaseUrl(settings);
    const slug = app.detail_page_slug || app.slug;
    const loc = `${baseUrl}/${encodeURIComponent(slug)}/index.html`;
    let xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
    if (xml.includes(loc)) return;
    const today = new Date().toISOString().split('T')[0];
    const entry = `  <url>\n    <loc>${escXml(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
    if (xml.includes('</urlset>')) {
      xml = xml.replace('</urlset>', entry + '</urlset>');
      fs.writeFileSync(SITEMAP_PATH, xml, 'utf8');
    }
  } catch (err) {
    console.warn('[SEO] Could not append app to sitemap.xml:', err.message);
  }
}

// Explicit admin-triggered full regenerate (leaves robots.txt untouched unless missing!)
async function regenerateSitemapAndLlm(db) {
  if (IS_READONLY_FS) {
    return { ok: false, readonly: true, apps: 0 };
  }
  const [site, apps] = await Promise.all([db.getSiteData(), db.listApps({ includeInactive: false })]);
  if (!fs.existsSync(ROBOTS_PATH)) {
    fs.writeFileSync(ROBOTS_PATH, generateRobotsTxt(site.settings), 'utf8');
  }
  fs.writeFileSync(SITEMAP_PATH, generateSitemapXml(site.settings, apps), 'utf8');
  fs.writeFileSync(LLM_PATH, generateLlmXml(site, apps), 'utf8');
  return { ok: true, apps: apps.length };
}

module.exports = {
  ROBOTS_PATH,
  SITEMAP_PATH,
  LLM_PATH,
  getBaseUrl,
  generateRobotsTxt,
  generateSitemapXml,
  generateLlmXml,
  ensureSeoFilesExist,
  appendAppToSitemap,
  regenerateSitemapAndLlm,
};
