require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const db = require('./lib/db');
const { renderAppDetailPage } = require('./lib/detail-template');
const {
  ROBOTS_PATH,
  SITEMAP_PATH,
  LLM_PATH,
  generateRobotsTxt,
  generateSitemapXml,
  generateLlmXml,
  ensureSeoFilesExist,
  appendAppToSitemap,
  regenerateSitemapAndLlm,
} = require('./lib/seo-files');
const {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  isValidPinFormat,
  hashPin,
  verifyPinHash,
  signSession,
  verifySession,
  parseCookies,
  getClientIp,
  checkRateLimit,
  recordFailedAttempt,
  clearAttempts,
  isSafeUrl,
  sanitizeSlug,
  setSessionCookie,
  clearSessionCookie,
} = require('./lib/security');

const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = process.env.VERCEL === '1';
const IS_PROD = process.env.NODE_ENV === 'production' || IS_VERCEL;

// Generate ephemeral secret if missing in dev (warn loudly!)
const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 24)
    ? process.env.SESSION_SECRET
    : (() => {
        console.warn('[SECURITY] SESSION_SECRET missing or too short — generating ephemeral secret for this run. Set a persistent SESSION_SECRET in .env!');
        return crypto.randomBytes(48).toString('hex');
      })();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers (allow Google Fonts, Font Awesome CDN, and external app icon URLs)
app.use(
  helmet({
    hsts: IS_PROD,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https:', 'http:'],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: IS_PROD ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use('/api/admin/upload-icon', express.json({ limit: '4mb' }));
app.use(express.json({ limit: '1mb' }));

// Block direct web access to backend/sensitive files & folders
const BLOCKED_PREFIXES = ['/lib', '/data', '/supabase', '/scripts', '/node_modules', '/.env', '/.git', '/package.json', '/package-lock.json', '/server.js', '/vercel.json', '/.vercelignore', '/readme.md', '/api/index.js'];
app.use((req, res, next) => {
  let decoded = req.path;
  try { decoded = decodeURIComponent(req.path); } catch {}
  const p = decoded.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/');
  if (BLOCKED_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix + '/') || p.includes('/..'))) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
});

// Middleware: require verified admin session cookie
function requireAdmin(req, res, next) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[SESSION_COOKIE_NAME];
  const session = verifySession(token, SESSION_SECRET);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({ error: 'Unauthorized. Please unlock with your 4-digit PIN.' });
  }
  req.adminSession = session;
  next();
}

// Validate & normalize app payload (NO APK upload — referral link only!)
function normalizeAppInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) return { error: 'App name is required.' };
    out.name = name.slice(0, 80);
  }
  if (!partial || body.slug !== undefined) {
    const slug = sanitizeSlug(body.slug || body.name || '');
    if (!slug) return { error: 'Valid slug is required.' };
    out.slug = slug;
  }
  if (!partial || body.referral_url !== undefined) {
    const refUrl = String(body.referral_url || '').trim();
    if (!isSafeUrl(refUrl, true)) {
      return { error: 'A valid referral/download link (http:// or https://) is required. APK uploads are not used.' };
    }
    if (/\.apk(\?|$)/i.test(refUrl) && !/^https?:\/\//i.test(refUrl)) {
      return { error: 'Only external referral links are allowed.' };
    }
    out.referral_url = refUrl;
  }
  if (body.icon_url !== undefined || !partial) {
    const iconUrl = String(body.icon_url || 'assets/images/logo.jpeg').trim();
    if (!isSafeUrl(iconUrl, true)) {
      return { error: 'Icon URL must be a valid http(s) URL or local assets/images/... path.' };
    }
    out.icon_url = iconUrl;
  }
  if (body.rank_order !== undefined || !partial) {
    const rank = parseInt(body.rank_order, 10);
    out.rank_order = Number.isFinite(rank) && rank > 0 ? rank : 1;
  }
  if (body.bonus_amount !== undefined || !partial) {
    const bAmt = parseInt(body.bonus_amount, 10);
    out.bonus_amount = Number.isFinite(bAmt) && bAmt >= 0 ? bAmt : 45;
  }
  if (body.bonus_text !== undefined || !partial) {
    const txt = String(body.bonus_text || '').trim();
    const amt = out.bonus_amount !== undefined ? out.bonus_amount : 45;
    out.bonus_text = txt || `🎁 Sign Up Bonus ₹${amt}`;
  }
  if (body.min_withdrawal_amount !== undefined || !partial) {
    const wAmt = parseInt(body.min_withdrawal_amount, 10);
    out.min_withdrawal_amount = Number.isFinite(wAmt) && wAmt >= 0 ? wAmt : 100;
  }
  if (body.min_withdrawal !== undefined || !partial) {
    const txt = String(body.min_withdrawal || '').trim();
    const amt = out.min_withdrawal_amount !== undefined ? out.min_withdrawal_amount : 100;
    out.min_withdrawal = txt || `Min Withdrawal ₹${amt}`;
  }
  if (body.detail_page_slug !== undefined || !partial) {
    out.detail_page_slug = body.detail_page_slug ? sanitizeSlug(body.detail_page_slug) : '';
  }
  if (body.category !== undefined || !partial) {
    const cat = String(body.category || 'Rummy').trim();
    out.category = ['Rummy', 'Diwa', 'Slots', 'Teen Patti', 'Other'].includes(cat) ? cat : 'Rummy';
  }
  if (body.players_count !== undefined || !partial) {
    out.players_count = String(body.players_count || '150.0K').trim().slice(0, 30);
  }
  if (body.rating !== undefined || !partial) {
    const r = Number(body.rating);
    out.rating = Number.isFinite(r) ? Math.min(5, Math.max(1, Math.round(r * 10) / 10)) : 4.5;
  }
  if (body.description !== undefined || !partial) {
    out.description = String(body.description || '').trim().slice(0, 1000);
  }
  ['is_new', 'is_diwa', 'is_slider', 'is_top_rated', 'is_popup', 'is_active'].forEach((flag) => {
    if (body[flag] !== undefined || !partial) {
      out[flag] = body[flag] === undefined ? (flag === 'is_active') : Boolean(body[flag]);
    }
  });
  return { data: out };
}

// Block indexing & caching of private/API/redirect routes (ensures every click & stat is 100% live!)
app.use(['/admin', '/api', '/go'], (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

// HTML & XML escape helpers for safe SSR output
function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseSiteUrl(settings, req) {
  const configured = String(settings?.site_url || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(configured)) return configured;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  return `${proto}://${req.get('host')}`;
}

function absAssetUrl(baseUrl, url) {
  const u = String(url || '').trim();
  if (!u) return `${baseUrl}/assets/images/logo.jpeg`;
  if (/^https?:\/\//i.test(u)) return u;
  return `${baseUrl}/${u.replace(/^\/+/, '')}`;
}

// =====================================================================
// SINGLE SOURCE OF TRUTH: robots.txt, sitemap.xml & llm.xml
// Always serves the SINGLE file from project root so ANY manual code
// edit you make reflects LIVE immediately!
// =====================================================================
const SEO_CACHE_HEADER = IS_PROD
  ? 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400'
  : 'no-store';

app.get('/robots.txt', async (req, res) => {
  try {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', SEO_CACHE_HEADER);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (fs.existsSync(ROBOTS_PATH)) {
      return res.send(fs.readFileSync(ROBOTS_PATH, 'utf8'));
    }
    const site = await db.getSiteData();
    return res.send(generateRobotsTxt(site.settings, req));
  } catch (err) {
    res.status(500).type('text/plain').send('User-agent: *\nAllow: /\n');
  }
});

app.get('/sitemap.xml', async (req, res) => {
  try {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', SEO_CACHE_HEADER);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (fs.existsSync(SITEMAP_PATH)) {
      return res.send(fs.readFileSync(SITEMAP_PATH, 'utf8'));
    }
    const [site, apps] = await Promise.all([db.getSiteData(), db.listApps({ includeInactive: false })]);
    return res.send(generateSitemapXml(site.settings, apps, req));
  } catch (err) {
    console.error('[SEO] sitemap.xml error:', err.message);
    res.status(500).type('text/plain').send('Failed to load sitemap');
  }
});

app.get(['/llm.xml', '/llms.xml'], async (req, res) => {
  try {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', SEO_CACHE_HEADER);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (fs.existsSync(LLM_PATH)) {
      return res.send(fs.readFileSync(LLM_PATH, 'utf8'));
    }
    const [site, apps] = await Promise.all([db.getSiteData(), db.listApps({ includeInactive: false })]);
    return res.send(generateLlmXml(site, apps, req));
  } catch (err) {
    console.error('[SEO] llm.xml error:', err.message);
    res.status(500).type('text/plain').send('Failed to load llm.xml');
  }
});

// =====================================================================
// PWA ROUTES: manifest.webmanifest, sw.js & offline.html
// =====================================================================
app.get('/manifest.webmanifest', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.webmanifest'));
});

app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'sw.js'));
});

app.get('/offline.html', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.join(__dirname, 'offline.html'));
});

// =====================================================================
// SSR SEO HOMEPAGE (Search engines receive full live DB content + JSON-LD)
// =====================================================================
const HOME_TEMPLATE_CANDIDATES = [
  path.join(__dirname, 'templates', 'home.html'),
  path.join(process.cwd(), 'templates', 'home.html'),
  path.join(__dirname, 'index.html'),
  path.join(process.cwd(), 'index.html'),
];

function readHomeTemplate() {
  for (const fp of HOME_TEMPLATE_CANDIDATES) {
    if (fs.existsSync(fp)) {
      return fs.readFileSync(fp, 'utf8');
    }
  }
  throw new Error('Home template file not found in any candidate path.');
}

async function renderHomeSsr(req, res) {
  try {
    const [site, apps] = await Promise.all([db.getSiteData(), db.listApps({ includeInactive: false })]);
    const s = site.settings || {};
    const faqs = site.faqs || [];
    const baseUrl = getBaseSiteUrl(s, req);

    const clampSeo = (str, maxLen) => {
      const clean = String(str || '').replace(/\s+/g, ' ').trim();
      if (clean.length <= maxLen) return clean;
      const cut = clean.slice(0, maxLen);
      const sp = cut.lastIndexOf(' ');
      return (sp > maxLen * 0.6 ? cut.slice(0, sp) : cut).trim();
    };
    const title = clampSeo(s.site_title || 'All Yono Rummy – Best Rummy Apps List 2026 & Sign Up Bonus', 68);
    const desc = clampSeo(s.meta_description || 'Explore All Yono Rummy & top Rummy Apps 2026. Compare Yono 777, Diwa Rummy & 85+ Yono Games with sign-up bonuses, min withdrawal ₹100 & official links.', 155);
    const keywords = s.seo_keywords || 'rummy, yono rummy, all yono rummy, rummy app, yono games';
    const ogImg = absAssetUrl(baseUrl, s.og_image_url || s.logo_url);
    const brandName = s.brand_name || 'AL YONO RUMMY';

    // Build rich JSON-LD @graph
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: brandName,
          url: `${baseUrl}/`,
          description: desc,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${baseUrl}/?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'Organization',
          name: brandName,
          url: `${baseUrl}/`,
          logo: absAssetUrl(baseUrl, s.logo_url),
          sameAs: s.telegram_url ? [s.telegram_url] : [],
        },
        {
          '@type': 'ItemList',
          name: 'All Yono Rummy & Top Rummy Apps List',
          numberOfItems: apps.length,
          itemListElement: apps.slice(0, 50).map((a, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: a.name,
            url: a.detail_page_slug ? `${baseUrl}/${encodeURIComponent(a.detail_page_slug)}/` : `${baseUrl}/go/${encodeURIComponent(a.slug)}`,
          })),
        },
        ...(faqs.length ? [{
          '@type': 'FAQPage',
          mainEntity: faqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: { '@type': 'Answer', text: f.answer },
          })),
        }] : []),
      ],
    };

    const verifyTags = [
      s.google_verification ? `<meta name="google-site-verification" content="${escHtml(s.google_verification)}" />` : '',
      s.bing_verification ? `<meta name="msvalidate.01" content="${escHtml(s.bing_verification)}" />` : '',
    ].filter(Boolean).join('\n  ');

    // Escape </script> inside JSON-LD safely
    const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
    const ssrHead = `${verifyTags}\n  <script type="application/ld+json">${safeJsonLd}</script>`;

    const ssrAppsHtml = apps.map((a, idx) => {
      const detSlug = a.detail_page_slug || a.slug;
      const detHref = `${encodeURIComponent(detSlug)}/index.html`;
      const icon = isSafeUrl(a.icon_url, true) ? a.icon_url : 'assets/images/logo.jpeg';
      const playersLabel = `${String(a.players_count || '150.0K').replace(/\s*players$/i, '')} players`;
      const bonusLabel = a.bonus_amount ? `Signup Bonus ₹${a.bonus_amount}` : String(a.bonus_text || '').replace(/^🎁\s*/, '');
      return `<div class="app-list-row" data-bonus="${escHtml(a.bonus_amount || 0)}" data-rank="${escHtml(a.rank_order || idx + 1)}">
        <div class="app-card-left">
          <div class="app-icon-col"><a href="${escHtml(detHref)}"><img src="${escHtml(icon)}" alt="${escHtml(a.name)}" loading="lazy" decoding="async" width="68" height="68" /></a></div>
          <div class="app-meta-col">
            <h2 class="app-title-heading"><a href="${escHtml(detHref)}">${escHtml(a.name)}</a></h2>
            <div class="app-players-row"><i class="fa-solid fa-user-group"></i><span>${escHtml(playersLabel)}</span></div>
            <div class="app-bonus-heading"><a href="${escHtml(detHref)}"><i class="fa-solid fa-gift"></i><span>${escHtml(bonusLabel)}</span></a></div>
          </div>
        </div>
        <div class="app-action-col"><a class="app-download-btn" href="${escHtml(detHref)}"><span>Download</span><i class="fa-solid fa-arrow-down"></i></a></div>
      </div>`;
    }).join('\n      ');

    const ssrFaqsHtml = faqs.map((f, i) => `
      <div class="faq-item${i === 0 ? ' open' : ''}">
        <button type="button" class="faq-question">${escHtml(f.question)}</button>
        <div class="faq-answer">${escHtml(f.answer)}</div>
      </div>`).join('\n');

    const fTabs = site.feature_tabs || [];
    const ssrFeatureBtns = fTabs.map((t, i) => `<button type="button" class="tab-btn${i === 0 ? ' active' : ''}" data-ft-idx="${i}">${escHtml(t.tab_label)}</button>`).join('');
    const ssrFeaturePanels = fTabs.map((t, i) => `<div class="tab-content${i === 0 ? ' active' : ''}" data-ft-panel="${i}"><strong>${escHtml(t.heading)}</strong> ${escHtml(t.body)}</div>`).join('');

    const gTabs = site.guide_tabs || [];
    const ssrGuideBtns = gTabs.map((t, i) => `<button type="button" class="tab-btn${i === 0 ? ' active' : ''}" data-gt-idx="${i}">${escHtml(t.tab_label)}</button>`).join('');
    const ssrGuidePanels = gTabs.map((t, i) => `<div class="tab-content${i === 0 ? ' active' : ''}" data-gt-panel="${i}"><strong>${escHtml(t.heading)}</strong> ${escHtml(t.body)}</div>`).join('');

    const sliderItems = apps.filter((a) => a.is_slider);
    const sItems = sliderItems.length ? sliderItems : apps.slice(0, 10);
    const renderSliderSet = (arr) => arr.map((a) => {
      const detSlug = a.detail_page_slug || a.slug;
      const icon = isSafeUrl(a.icon_url, true) ? a.icon_url : 'assets/images/logo.jpeg';
      return `<a href="${escHtml(encodeURIComponent(detSlug) + '/index.html')}" class="app-card-item"><img src="${escHtml(icon)}" alt="${escHtml(a.name)}" class="app-card-img" loading="lazy" width="75" height="75" /><span class="app-card-name">${escHtml(a.name)}</span></a>`;
    }).join('');
    const ssrSliderHtml = renderSliderSet(sItems) + renderSliderSet(sItems);

    const setEl = (htmlStr, id, tag, content) =>
      htmlStr.replace(new RegExp(`<${tag}([^>]*id="${id}"[^>]*)>[\\s\\S]*?<\\/${tag}>`, 'i'), `<${tag}$1>${content}</${tag}>`);
    const setAttr = (htmlStr, id, attr, value) => {
      if (!value) return htmlStr;
      return htmlStr.replace(
        new RegExp(`(<[^>]*\\bid="${id}"[^>]*\\b${attr}=")([^"]*)(")`, 'i'),
        `$1${escHtml(value)}$3`
      );
    };

    let tpl = readHomeTemplate();
    tpl = tpl
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(title)}</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/i, `<meta name="description" content="${escHtml(desc)}" />`)
      .replace(/<meta name="keywords" content="[^"]*"\s*\/?>/i, `<meta name="keywords" content="${escHtml(keywords)}" />`)
      .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${escHtml(baseUrl + '/')}" />`)
      .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${escHtml(title)}" />`)
      .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${escHtml(desc)}" />`)
      .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${escHtml(baseUrl + '/')}" />`)
      .replace(/<meta property="og:image" content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${escHtml(ogImg)}" />`)
      .replace(/<meta name="twitter:title" content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${escHtml(title)}" />`)
      .replace(/<meta name="twitter:description" content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${escHtml(desc)}" />`)
      .replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${escHtml(ogImg)}" />`)
      .replace('<!--SSR_SEO_HEAD-->', ssrHead)
      .replace(/<section id="all-apps-list" class="apps-list-container"><!--SSR_APPS_LIST-->[\s\S]*?<\/section>/i, `<section id="all-apps-list" class="apps-list-container" data-ssr-layout="banner-v2">${ssrAppsHtml}\n    </section>`)
      .replace('<!--SSR_FAQS-->', ssrFaqsHtml);

    if (s.logo_url && isSafeUrl(s.logo_url, true)) {
      tpl = setAttr(tpl, 'headerLogo', 'src', s.logo_url);
      tpl = setAttr(tpl, 'heroLogo', 'src', s.logo_url);
    }
    if (s.hero_graphic_url && isSafeUrl(s.hero_graphic_url, true)) {
      tpl = setAttr(tpl, 'heroGraphic', 'src', s.hero_graphic_url);
    }
    if (s.promo_banner_1_url && isSafeUrl(s.promo_banner_1_url, true)) {
      tpl = setAttr(tpl, 'promoBanner1', 'src', s.promo_banner_1_url);
    }
    if (s.promo_banner_2_url && isSafeUrl(s.promo_banner_2_url, true)) {
      tpl = setAttr(tpl, 'promoBanner2', 'src', s.promo_banner_2_url);
    }
    if (s.telegram_url && isSafeUrl(s.telegram_url, false)) {
      tpl = setAttr(tpl, 'navTelegram', 'href', s.telegram_url);
      tpl = setAttr(tpl, 'communityBtn', 'href', s.telegram_url);
      tpl = setAttr(tpl, 'footerTelegram', 'href', s.telegram_url);
      tpl = setAttr(tpl, 'floatingTelegramBtn', 'href', s.telegram_url);
      tpl = setAttr(tpl, 'popTelegramBtn', 'href', s.telegram_url);
    }
    if (s.telegram_button_text) {
      tpl = setEl(tpl, 'floatingTelegramBtn', 'a', escHtml(s.telegram_button_text));
    }

    tpl = setEl(tpl, 'brandTitle', 'h1', escHtml(brandName));
    tpl = setEl(tpl, 'heroTitle', 'h2', escHtml(s.hero_title || 'Al Yono Games'));
    tpl = setEl(tpl, 'heroSubtitle', 'p', escHtml(s.hero_subtitle || 'Play Your Favourite Games\nAnytime, Anywhere!').replace(/\n/g, '<br />'));
    tpl = setEl(tpl, 'appsCountPill', 'span', `${apps.length} Apps`);
    tpl = setEl(tpl, 'seoIntroText', 'p', escHtml(s.seo_intro || ''));
    tpl = setEl(tpl, 'seoGuideTitle', 'h2', escHtml(s.seo_guide_title || 'All Yono Rummy & Rummy App Guide 2026'));
    tpl = setEl(tpl, 'seoGuideBody', 'p', escHtml(s.seo_guide_body || ''));
    tpl = setEl(tpl, 'noticeTitle', 'h2', escHtml(s.important_notice_title || '⚠ Important Notice'));
    tpl = setEl(tpl, 'noticeBody', 'p', escHtml(s.important_notice_body || ''));
    tpl = setEl(tpl, 'alertTitle', 'h2', escHtml(s.alert_title || 'Alert:'));
    tpl = setEl(tpl, 'alertBody', 'p', escHtml(s.alert_body || ''));
    tpl = setEl(tpl, 'featureTabButtons', 'div', ssrFeatureBtns);
    tpl = setEl(tpl, 'featureTabContents', 'div', ssrFeaturePanels);
    tpl = setEl(tpl, 'guideBadge', 'span', escHtml(s.guide_badge || 'PLAYER GUIDE'));
    tpl = setEl(tpl, 'guideTitle', 'h2', escHtml(s.guide_title || 'Start Smart: Tips for New Players'));
    tpl = setEl(tpl, 'guideSubtitle', 'p', escHtml(s.guide_subtitle || ''));
    tpl = setEl(tpl, 'guideTabButtons', 'div', ssrGuideBtns);
    tpl = setEl(tpl, 'guideTabContents', 'div', ssrGuidePanels);
    tpl = setEl(tpl, 'communityTitle', 'h3', escHtml(s.community_title || 'Join Community Discussions'));
    tpl = setEl(tpl, 'communityDesc', 'p', escHtml(s.community_desc || ''));
    tpl = setEl(tpl, 'communityBtn', 'a', escHtml(s.community_btn_text || 'CONNECT WITH PLAYERS'));
    tpl = setEl(tpl, 'statGames', 'span', escHtml(s.stat_games || '90+'));
    tpl = setEl(tpl, 'statPlayers', 'span', escHtml(s.stat_players || '25K+'));
    tpl = setEl(tpl, 'statTournaments', 'span', escHtml(s.stat_tournaments || '125+'));
    tpl = setEl(tpl, 'legalTitle', 'h4', escHtml(s.legal_disclaimer_title || '⚠️ Important Disclaimer & Notice'));
    tpl = setEl(tpl, 'legalBody', 'p', escHtml(s.legal_disclaimer_body || ''));
    tpl = setEl(tpl, 'ageBadge', 'span', escHtml(s.age_badge || '🔞 18+ ONLY'));
    tpl = setEl(tpl, 'sliderTitleText', 'span', escHtml(s.slider_title || 'All Diwa & New Apps'));
    tpl = setEl(tpl, 'sliderBadge', 'span', escHtml(s.slider_badge || 'Hot'));
    tpl = setEl(tpl, 'sliderTrack', 'div', ssrSliderHtml);
    tpl = setEl(tpl, 'footerCopyright', 'p', escHtml(s.footer_copyright || '© 2026 AL YONO RUMMY. For informational purposes only. 18+ Only.'));

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(tpl);
  } catch (err) {
    console.error('[SSR] Homepage render error:', err.stack || err.message);
    try {
      const fallback = readHomeTemplate();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(fallback);
    } catch (e2) {
      return res.status(500).json({ error: 'Homepage render failed: ' + err.message });
    }
  }
}

app.get(['/', '/index.html'], renderHomeSsr);

// =====================================================================
// PUBLIC API (Zero secrets, read-only public catalog)
// =====================================================================
app.get('/api/health', (req, res) => {
  res.json({ ok: true, db_mode: db.mode, timestamp: new Date().toISOString() });
});

app.get('/api/site', async (req, res) => {
  try {
    const data = await db.getSiteData();
    res.json(data);
  } catch (err) {
    console.error('[API] GET /api/site error:', err.message);
    res.status(500).json({ error: 'Failed to load site data.' });
  }
});

app.get('/api/apps', async (req, res) => {
  try {
    const apps = await db.listApps({
      includeInactive: false,
      category: String(req.query.category || ''),
      filter: String(req.query.filter || ''),
      search: String(req.query.search || ''),
    });
    res.json({ apps, total: apps.length });
  } catch (err) {
    console.error('[API] GET /api/apps error:', err.message);
    res.status(500).json({ error: 'Failed to load apps.' });
  }
});

app.get('/api/popup', async (req, res) => {
  try {
    const [siteData, popupApp] = await Promise.all([db.getSiteData(), db.getPopupApp()]);
    const enabled = String(siteData.settings?.popup_enabled ?? 'true').toLowerCase() !== 'false';
    const badge = siteData.settings?.popup_badge || '🔥 POPULAR APP';
    const ctaText = siteData.settings?.popup_cta_text || 'Download Now & Claim Bonus';
    res.json({ enabled, badge, cta_text: ctaText, app: enabled ? popupApp : null });
  } catch (err) {
    console.error('[API] GET /api/popup error:', err.message);
    res.status(500).json({ error: 'Failed to load popup app.' });
  }
});

app.get('/api/apps/:slug', async (req, res) => {
  try {
    const slug = sanitizeSlug(req.params.slug);
    const item = await db.getAppBySlug(slug);
    if (!item || item.is_active === false) {
      return res.status(404).json({ error: 'App not found.' });
    }
    res.json({ app: item });
  } catch (err) {
    console.error('[API] GET /api/apps/:slug error:', err.message);
    res.status(500).json({ error: 'Failed to load app details.' });
  }
});

// Referral Download Redirect with click tracking (NO APK file hosted!)
app.get('/go/:slug', async (req, res) => {
  try {
    const slug = sanitizeSlug(req.params.slug);
    const item = await db.getAppBySlug(slug);
    if (!item || !item.referral_url) {
      return res.redirect(302, '/');
    }
    if (!isSafeUrl(item.referral_url, true)) {
      return res.redirect(302, '/');
    }
    // Await click log before redirecting so Vercel Serverless never kills the write mid-flight!
    try {
      await Promise.race([
        db.recordClick(item, {
          referrer: req.headers.referer || '',
          userAgent: req.headers['user-agent'] || '',
        }),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch (err) {
      console.warn('[CLICK] Log failed:', err.message);
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    return res.redirect(302, item.referral_url);
  } catch (err) {
    console.error('[GO] Redirect error:', err.message);
    return res.redirect(302, '/');
  }
});

// =====================================================================
// ADMIN AUTH API (4-Digit PIN — Verified Strictly on Backend!)
// =====================================================================
app.get('/api/admin/session', (req, res) => {
  const cookies = parseCookies(req.headers.cookie || '');
  const session = verifySession(cookies[SESSION_COOKIE_NAME], SESSION_SECRET);
  if (!session || session.role !== 'admin') {
    return res.json({ authenticated: false });
  }
  return res.json({ authenticated: true, expiresAt: session.exp });
});

app.post('/api/admin/login', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(ip);
    if (limit.blocked) {
      return res.status(429).json({
        error: `Too many wrong PIN attempts. Try again in ${limit.retryAfterSeconds} seconds.`,
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    const pin = String(req.body?.pin || '').trim();
    if (!isValidPinFormat(pin)) {
      return res.status(400).json({ error: 'PIN must be exactly 4 digits (0-9).' });
    }

    const storedHash = await db.getAdminPinHash();
    if (!storedHash || !verifyPinHash(pin, storedHash)) {
      const status = recordFailedAttempt(ip);
      if (status.locked) {
        return res.status(429).json({
          error: `Account locked for 15 minutes due to 5 wrong PIN attempts.`,
          retryAfterSeconds: status.retryAfterSeconds,
        });
      }
      return res.status(401).json({
        error: `Incorrect 4-digit PIN. ${status.remaining} attempt(s) remaining.`,
        remainingAttempts: status.remaining,
      });
    }

    clearAttempts(ip);
    const token = signSession(
      { role: 'admin', iat: Date.now(), exp: Date.now() + SESSION_TTL_MS },
      SESSION_SECRET
    );
    setSessionCookie(res, token, IS_PROD);
    return res.json({ ok: true, message: 'Admin panel unlocked.' });
  } catch (err) {
    console.error('[AUTH] Login error:', err.message);
    return res.status(500).json({ error: 'Authentication service error.' });
  }
});

app.post('/api/admin/logout', (req, res) => {
  clearSessionCookie(res, IS_PROD);
  res.json({ ok: true });
});

app.post('/api/admin/change-pin', requireAdmin, async (req, res) => {
  try {
    const currentPin = String(req.body?.current_pin || '').trim();
    const newPin = String(req.body?.new_pin || '').trim();
    const confirmPin = String(req.body?.confirm_pin || '').trim();

    if (!isValidPinFormat(currentPin) || !isValidPinFormat(newPin)) {
      return res.status(400).json({ error: 'Current and new PIN must each be exactly 4 digits.' });
    }
    if (confirmPin && newPin !== confirmPin) {
      return res.status(400).json({ error: 'New PIN and confirmation do not match.' });
    }

    const storedHash = await db.getAdminPinHash();
    if (!storedHash || !verifyPinHash(currentPin, storedHash)) {
      return res.status(401).json({ error: 'Current 4-digit PIN is incorrect.' });
    }

    await db.setAdminPinHash(hashPin(newPin));
    return res.json({ ok: true, message: '4-digit Admin PIN updated successfully.' });
  } catch (err) {
    console.error('[AUTH] Change PIN error:', err.message);
    return res.status(500).json({ error: 'Failed to update PIN.' });
  }
});

// =====================================================================
// PROTECTED ADMIN CRUD API (All require valid HttpOnly session cookie)
// =====================================================================
app.get('/api/admin/dashboard', requireAdmin, async (req, res) => {
  try {
    const stats = await db.getDashboardStats();
    res.json(stats);
  } catch (err) {
    console.error('[ADMIN] Dashboard error:', err.message);
    res.status(500).json({ error: 'Failed to load dashboard stats.' });
  }
});

app.get('/api/admin/apps', requireAdmin, async (req, res) => {
  try {
    const apps = await db.listApps({
      includeInactive: true,
      search: String(req.query.search || ''),
      filter: String(req.query.filter || ''),
      order: 'asc',
    });
    res.json({ apps, total: apps.length });
  } catch (err) {
    console.error('[ADMIN] GET apps error:', err.message);
    res.status(500).json({ error: 'Failed to fetch apps.' });
  }
});

app.post('/api/admin/apps', requireAdmin, async (req, res) => {
  try {
    const { data, error } = normalizeAppInput(req.body || {}, { partial: false });
    if (error) return res.status(400).json({ error });
    const created = await db.createApp(data);
    // Append only the new app URL to sitemap.xml without overwriting manual edits
    db.getSiteData().then((s) => appendAppToSitemap(s.settings, created)).catch(() => {});
    res.status(201).json({ app: created });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An app with this slug already exists.' });
    }
    console.error('[ADMIN] POST app error:', err.message);
    res.status(500).json({ error: 'Failed to create app.' });
  }
});

app.put('/api/admin/apps/:id', requireAdmin, async (req, res) => {
  try {
    const { data, error } = normalizeAppInput(req.body || {}, { partial: true });
    if (error) return res.status(400).json({ error });
    const updated = await db.updateApp(req.params.id, data);
    if (!updated) return res.status(404).json({ error: 'App not found.' });
    res.json({ app: updated });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An app with this slug already exists.' });
    }
    console.error('[ADMIN] PUT app error:', err.message);
    res.status(500).json({ error: 'Failed to update app.' });
  }
});

// Magic-byte image signature verification (prevents disguised HTML/SVG/executables)
function detectImageMime(buf) {
  if (!buf || buf.length < 16) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // GIF: GIF8
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  // WEBP: RIFF....WEBP
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

app.post('/api/admin/upload-icon', requireAdmin, async (req, res) => {
  try {
    const dataUrl = String(req.body?.data_url || '').trim();
    const filename = String(req.body?.filename || 'icon').trim().slice(0, 100);
    const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!m) {
      return res.status(400).json({ error: 'Please select a valid PNG, JPG, WebP, or GIF image file.' });
    }
    const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    if (buffer.length < 16 || buffer.length > 2 * 1024 * 1024) {
      return res.status(400).json({ error: 'Icon file must be under 2 MB.' });
    }
    const detectedMime = detectImageMime(buffer);
    if (!detectedMime) {
      return res.status(400).json({ error: 'Invalid or corrupted image file.' });
    }
    const uploaded = await db.uploadAppIcon({ buffer, mimeType: detectedMime, filename });
    return res.json({ ok: true, url: uploaded.url });
  } catch (err) {
    console.error('[ADMIN] Icon upload error:', err.message);
    return res.status(500).json({ error: 'Failed to upload icon. Please try again.' });
  }
});

app.post('/api/admin/apps/:id/set-popup', requireAdmin, async (req, res) => {
  try {
    const updated = await db.setPopupApp(req.params.id);
    if (!updated) return res.status(404).json({ error: 'App not found.' });
    res.json({ app: updated, message: `${updated.name} is now set as the homepage popup app.` });
  } catch (err) {
    console.error('[ADMIN] set-popup error:', err.message);
    res.status(500).json({ error: 'Failed to set popup app.' });
  }
});

app.delete('/api/admin/apps/:id', requireAdmin, async (req, res) => {
  try {
    const remainingApps = await db.deleteApp(req.params.id);
    res.json({ ok: true, apps: remainingApps });
  } catch (err) {
    console.error('[ADMIN] DELETE app error:', err.message);
    res.status(500).json({ error: 'Failed to delete app.' });
  }
});

app.get('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const data = await db.getSiteData();
    res.json(data);
  } catch (err) {
    console.error('[ADMIN] GET settings error:', err.message);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    if (typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Invalid settings payload.' });
    }
    // Validate URL-type setting fields
    for (const k of ['logo_url', 'hero_graphic_url', 'telegram_url', 'promo_banner_1_url', 'promo_banner_2_url']) {
      if (body[k] !== undefined && body[k] !== '' && !isSafeUrl(String(body[k]), true)) {
        return res.status(400).json({ error: `Invalid URL for ${k}` });
      }
    }
    const updated = await db.updateSiteSettings(body);
    res.json(updated);
  } catch (err) {
    console.error('[ADMIN] PUT settings error:', err.message);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

app.put('/api/admin/tabs/:type', requireAdmin, async (req, res) => {
  try {
    const type = req.params.type;
    if (type !== 'feature_tabs' && type !== 'guide_tabs') {
      return res.status(400).json({ error: 'Invalid tabs type.' });
    }
    const tabs = req.body?.tabs;
    if (!Array.isArray(tabs) || tabs.length === 0) {
      return res.status(400).json({ error: 'tabs must be a non-empty array.' });
    }
    const updated = await db.replaceTabs(type, tabs);
    res.json({ tabs: updated });
  } catch (err) {
    console.error('[ADMIN] PUT tabs error:', err.message);
    res.status(500).json({ error: 'Failed to update tabs.' });
  }
});

app.get('/api/admin/faqs', requireAdmin, async (req, res) => {
  try {
    const faqs = await db.listFaqs({ includeInactive: true });
    res.json({ faqs });
  } catch (err) {
    console.error('[ADMIN] GET faqs error:', err.message);
    res.status(500).json({ error: 'Failed to load FAQs.' });
  }
});

app.post('/api/admin/faqs', requireAdmin, async (req, res) => {
  try {
    const question = String(req.body?.question || '').trim();
    const answer = String(req.body?.answer || '').trim();
    if (!question || !answer) return res.status(400).json({ error: 'Question and answer are required.' });
    const created = await db.createFaq({
      sort_order: parseInt(req.body?.sort_order, 10) || 1,
      question,
      answer,
      is_active: req.body?.is_active !== false,
    });
    res.status(201).json({ faq: created });
  } catch (err) {
    console.error('[ADMIN] POST faq error:', err.message);
    res.status(500).json({ error: 'Failed to create FAQ.' });
  }
});

app.put('/api/admin/faqs/:id', requireAdmin, async (req, res) => {
  try {
    const updates = {};
    if (req.body?.question !== undefined) updates.question = String(req.body.question).trim();
    if (req.body?.answer !== undefined) updates.answer = String(req.body.answer).trim();
    if (req.body?.sort_order !== undefined) updates.sort_order = parseInt(req.body.sort_order, 10) || 1;
    if (req.body?.is_active !== undefined) updates.is_active = Boolean(req.body.is_active);
    const updated = await db.updateFaq(req.params.id, updates);
    if (!updated) return res.status(404).json({ error: 'FAQ not found.' });
    res.json({ faq: updated });
  } catch (err) {
    console.error('[ADMIN] PUT faq error:', err.message);
    res.status(500).json({ error: 'Failed to update FAQ.' });
  }
});

app.delete('/api/admin/faqs/:id', requireAdmin, async (req, res) => {
  try {
    const deleted = await db.deleteFaq(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'FAQ not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN] DELETE faq error:', err.message);
    res.status(500).json({ error: 'Failed to delete FAQ.' });
  }
});

app.post('/api/admin/seo-files/regenerate', requireAdmin, async (req, res) => {
  try {
    const result = await regenerateSitemapAndLlm(db);
    if (result.readonly) {
      return res.json({ ok: true, message: 'Running on Vercel read-only filesystem — edit sitemap.xml / llm.xml in code and redeploy.' });
    }
    res.json({ ok: true, message: `Regenerated sitemap.xml & llm.xml (${result.apps} apps). robots.txt preserved.` });
  } catch (err) {
    console.error('[ADMIN] SEO regenerate error:', err.message);
    res.status(500).json({ error: 'Failed to regenerate SEO files.' });
  }
});

app.get('/api/admin/export', requireAdmin, async (req, res) => {
  try {
    const snapshot = await db.exportAll();
    res.setHeader('Content-Disposition', 'attachment; filename="alyonorummy-backup.json"');
    res.json(snapshot);
  } catch (err) {
    console.error('[ADMIN] Export error:', err.message);
    res.status(500).json({ error: 'Failed to export database.' });
  }
});

app.post('/api/admin/seed', requireAdmin, async (req, res) => {
  try {
    const result = await db.resetFromSeed();
    res.json(result);
  } catch (err) {
    console.error('[ADMIN] Seed error:', err.message);
    res.status(500).json({ error: 'Failed to re-seed database.' });
  }
});

// =====================================================================
// ADMIN PANEL ROUTE (/admin and /admin/)
// =====================================================================
app.get(['/admin', '/admin/'], (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});
app.use('/admin', express.static(path.join(__dirname, 'admin'), { index: 'index.html' }));

// =====================================================================
// UNIFIED APP DOWNLOAD / DETAIL PAGE (123-rummy / spin-dost style)
// Runs BEFORE express.static so ALL 89+ apps (including old legacy pages
// like spin-crush, yono-rummy, diwa-777, etc.) render the exact same
// modern, mobile-responsive download page with live Supabase data!
// =====================================================================
const RESERVED_SLUGS = new Set([
  'admin', 'api', 'go', 'assets', 'lib', 'data', 'supabase', 'scripts', 'node_modules', 'templates',
  'new-apps', 'all-diwa-rummy', 'contact-us-2', 'disclaimer',
  'sitemap.xml', 'robots.txt', 'llm.xml', 'llms.xml', 'favicon.ico',
  'manifest.webmanifest', 'sw.js', 'offline.html', '404.html',
]);

async function tryRenderDynamicAppPage(req, res, next) {
  const rawSlug = String(req.params.slug || '').toLowerCase().trim();
  if (!rawSlug || RESERVED_SLUGS.has(rawSlug) || !/^[a-z0-9-]+$/.test(rawSlug)) {
    return next();
  }
  try {
    const appItem = await db.getAppBySlug(rawSlug);
    if (!appItem || appItem.is_active === false) {
      return next();
    }
    const [site, allApps] = await Promise.all([
      db.getSiteData(),
      db.listApps({ includeInactive: false }),
    ]);
    const relatedApps = allApps.filter((a) => a.slug !== appItem.slug).slice(0, 6);
    const baseUrl = getBaseSiteUrl(site.settings, req);
    const html = renderAppDetailPage({
      app: appItem,
      relatedApps,
      settings: site.settings || {},
      baseUrl,
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(html);
  } catch (err) {
    console.error('[SSR] Dynamic app detail error:', err.message);
    return next();
  }
}

app.get('/:slug/index.html', tryRenderDynamicAppPage);
app.get('/:slug/', tryRenderDynamicAppPage);
app.get('/:slug', tryRenderDynamicAppPage);

// =====================================================================
// PUBLIC STATIC SITE (Non-app pages, CSS, JS, images — zero secrets!)
// =====================================================================
app.use(express.static(path.join(__dirname), {
  index: 'index.html',
  extensions: ['html'],
  dotfiles: 'ignore',
}));

// Fallback 404 — serve custom branded 404.html with true HTTP 404 status
const NOT_FOUND_CANDIDATES = [
  path.join(__dirname, '404.html'),
  path.join(process.cwd(), '404.html'),
];
function read404Page() {
  for (const fp of NOT_FOUND_CANDIDATES) {
    if (fs.existsSync(fp)) return fs.readFileSync(fp, 'utf8');
  }
  return null;
}

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  try {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Cache-Control', 'no-store');
    const html404 = read404Page();
    return res.status(404).send(html404 || readHomeTemplate());
  } catch {
    return res.status(404).send('Not Found');
  }
});

let initPromise = null;
function initOnce() {
  if (!initPromise) {
    initPromise = (async () => {
      await db.init(process.env);
      await ensureSeoFilesExist(db);
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function start() {
  await initOnce();
  const server = app.listen(PORT, () => {
    console.log(`========================================================`);
    console.log(`  AL YONO RUMMY server running on http://localhost:${PORT}`);
    console.log(`  Admin Panel: http://localhost:${PORT}/admin`);
    console.log(`  DB Mode: SUPABASE POSTGRESQL`);
    console.log(`========================================================`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[ERROR] Port ${PORT} is already in use!`);
      console.error(`Stop the running server first in PowerShell:`);
      console.error(`  Get-NetTCPConnection -LocalPort ${PORT} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`);
      console.error(`Or open the already-running site: http://localhost:${PORT}\n`);
      process.exit(1);
    }
    throw err;
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start server:', err.message || err);
    process.exit(1);
  });
}

module.exports = { app, start, initOnce };
