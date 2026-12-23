// Dynamic spin-dost-style App Detail Page SSR renderer
// Used for EVERY newly added app at /<slug>/index.html (and /<slug>/)

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function absUrl(baseUrl, u) {
  const s = String(u || '').trim();
  if (!s) return `${baseUrl}/assets/images/logo.jpeg`;
  if (/^https?:\/\//i.test(s)) return s;
  return `${baseUrl}/${s.replace(/^\/+/, '')}`;
}

function localIconPath(u) {
  const s = String(u || '').trim();
  if (!s) return '/assets/images/logo.jpeg';
  if (/^https?:\/\//i.test(s) || s.startsWith('/')) return s;
  return '/' + s.replace(/^\.\//, '');
}

function renderAppDetailPage({ app, relatedApps = [], settings = {}, baseUrl = 'https://alyonorummy.com' }) {
  const name = app.name || app.slug;
  const brand = settings.brand_name || 'AL YONO RUMMY';
  const tgUrl = settings.telegram_url || 'https://t.me/Alyonorummy';
  const siteLogo = localIconPath(settings.logo_url);
  const appIcon = localIconPath(app.icon_url);
  const appIconAbs = absUrl(baseUrl, app.icon_url);
  const pageUrl = `${baseUrl}/${encodeURIComponent(app.slug)}/index.html`;
  const dlUrl = `/go/${encodeURIComponent(app.slug)}`;
  const bonusAmt = Number(app.bonus_amount) || 50;
  const wdAmt = Number(app.min_withdrawal_amount) || 100;
  const rating = app.rating || '4.6';
  const players = app.players_count || '150K+';
  const desc = app.description && app.description.trim().length > 10
    ? app.description.trim()
    : `Explore ${name} on ${brand}. Claim ${app.bonus_text || `₹${bonusAmt} sign-up bonus`} with minimum withdrawal ₹${wdAmt} via UPI/Bank through the official referral link.`;

  const clampSeo = (str, maxLen) => {
    const clean = String(str || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen - 1);
    const sp = cut.lastIndexOf(' ');
    return (sp > maxLen * 0.6 ? cut.slice(0, sp) : cut).trim();
  };

  const seoTitle = clampSeo(`${name} – Yono Rummy App | ₹${bonusAmt} Sign Up Bonus`, 68);
  const seoDesc = clampSeo(
    `Download ${name} on ${brand} via official referral link. Claim ₹${bonusAmt} sign-up bonus, min withdrawal ₹${wdAmt}, ${rating}★ rating & setup guide.`,
    155
  );
  const seoKeywords = `${name.toLowerCase()}, ${app.slug.replace(/-/g, ' ')}, yono rummy, rummy app, all yono rummy, ${String(app.category || 'rummy').toLowerCase()} app, sign up bonus`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name,
        operatingSystem: 'Android',
        applicationCategory: 'GameApplication',
        url: pageUrl,
        image: appIconAbs,
        description: seoDesc,
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: String(rating),
          ratingCount: '1250',
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name, item: pageUrl },
        ],
      },
    ],
  };

  const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  const relatedHtml = relatedApps.slice(0, 6).map((r) => {
    const detHref = `/${encodeURIComponent(r.detail_page_slug || r.slug)}/index.html`;
    const playersLabel = `${String(r.players_count || '150.0K').replace(/\s*players$/i, '')} players`;
    const bonusLabel = r.bonus_amount ? `Signup Bonus ₹${r.bonus_amount}` : String(r.bonus_text || '').replace(/^🎁\s*/, '');
    return `
    <div class="rel-card">
      <div class="rel-card-left">
        <a href="${esc(detHref)}" class="rel-icon-link">
          <img src="${esc(localIconPath(r.icon_url))}" alt="${esc(r.name)}" loading="lazy" width="64" height="64" />
        </a>
        <div class="rel-info">
          <a href="${esc(detHref)}" class="rel-title">${esc(r.name)}</a>
          <div class="rel-players"><i class="fa-solid fa-user-group"></i><span>${esc(playersLabel)}</span></div>
          <a href="${esc(detHref)}" class="rel-bonus"><i class="fa-solid fa-gift"></i><span>${esc(bonusLabel)}</span></a>
        </div>
      </div>
      <a href="${esc(detHref)}" class="rel-dl-btn"><span>Download</span><i class="fa-solid fa-arrow-down"></i></a>
    </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en-US">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#023824" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="Al Yono Rummy" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <title>${esc(seoTitle)}</title>
  <meta name="description" content="${esc(seoDesc)}" />
  <meta name="keywords" content="${esc(seoKeywords)}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <link rel="canonical" href="${esc(pageUrl)}" />
  <meta property="og:site_name" content="${esc(brand)}" />
  <meta property="og:locale" content="en_IN" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(seoTitle)}" />
  <meta property="og:description" content="${esc(seoDesc)}" />
  <meta property="og:url" content="${esc(pageUrl)}" />
  <meta property="og:image" content="${esc(appIconAbs)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(seoTitle)}" />
  <meta name="twitter:description" content="${esc(seoDesc)}" />
  <meta name="twitter:image" content="${esc(appIconAbs)}" />
  <script type="application/ld+json">${safeJsonLd}</script>
  <link rel="icon" href="/assets/images/cropped-all_yono_app_512x512-32x32.png" sizes="32x32" />
  <link rel="icon" href="/assets/images/cropped-all_yono_app_512x512-192x192.png" sizes="192x192" />
  <link rel="apple-touch-icon" href="/assets/images/cropped-all_yono_app_512x512-180x180.png" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Montserrat:600,700,800,900|Poppins:400,500,600,700|Roboto:400,500,700&display=swap" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; max-width: 100%;
      background: #ffffff; color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Montserrat", sans-serif;
      overflow-x: hidden;
    }
    a { text-decoration: none; color: inherit; }

    /* Header (matches spin-dost/index.html) */
    .custom-header {
      background: linear-gradient(135deg, #064e3b 0%, #10b981 100%);
      padding: 10px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15);
    }
    .header-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .logo-img { width: 38px; height: 38px; border-radius: 9px; object-fit: cover; border: 1.5px solid #ffcc00; }
    .site-title { color: #ffffff; font-weight: 800; font-size: 16px; white-space: nowrap; }
    .sub-nav {
      background: #023824;
      display: flex;
      justify-content: center;
      gap: 10px;
      padding: 8px 8px;
      flex-wrap: wrap;
    }
    .sub-nav a {
      color: #ecfdf5;
      font-size: 11.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .sub-nav a:hover { color: #ffcc00; }

    .detail-main {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
      padding: 18px 12px 36px 12px;
      overflow-x: hidden;
    }

    /* Hero Section */
    .app-hero-section {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 16px 0 8px 0;
    }
    .app-hero-logo {
      width: 112px;
      height: 112px;
      border-radius: 24px;
      object-fit: cover;
      border: 3px solid #10b981;
      box-shadow: 0 10px 26px rgba(5, 150, 105, 0.25);
      margin-bottom: 14px;
      animation: floatIcon 3s ease-in-out infinite;
    }
    @keyframes floatIcon {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-5px); }
    }
    .app-hero-badge {
      display: inline-block;
      background: linear-gradient(135deg, #f97316, #ffcc00);
      color: #0b0f19;
      font-size: 10.5px;
      font-weight: 900;
      padding: 3px 12px;
      border-radius: 20px;
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .app-hero-title {
      font-family: "Montserrat", sans-serif;
      font-size: 28px;
      font-weight: 900;
      color: #024028;
      margin: 0;
      text-transform: uppercase;
    }

    /* Description */
    .app-description-section {
      text-align: center;
      padding: 8px 6px 14px 6px;
    }
    .sub-heading-main {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 5px 0;
    }
    .sub-heading-secondary {
      font-size: 14px;
      color: #475569;
      margin: 0;
    }
    .highlight-text {
      color: #dc2626;
      font-weight: 800;
    }

    /* Action Buttons */
    .action-buttons-container {
      display: flex;
      flex-direction: column;
      gap: 11px;
      margin: 10px 0 20px 0;
    }
    .btn-action {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 15px 18px;
      border-radius: 14px;
      font-family: "Montserrat", sans-serif;
      font-size: 15px;
      font-weight: 800;
      text-align: center;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .btn-action:hover { transform: translateY(-2px); }
    .btn-download {
      background: linear-gradient(135deg, #059669 0%, #10b981 100%);
      color: #ffffff;
      box-shadow: 0 8px 22px rgba(16, 185, 129, 0.35);
    }
    .btn-telegram {
      background: linear-gradient(135deg, #0088cc 0%, #00a8e8 100%);
      color: #ffffff;
      box-shadow: 0 6px 18px rgba(0, 136, 204, 0.28);
    }

    /* Single-line Stats Bar (matches spin-dost) */
    .stats-container-single-line {
      background: #0b0f19;
      border-radius: 16px;
      padding: 14px 8px;
      margin-bottom: 20px;
      color: #ffffff;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.16);
    }
    .stats-flex-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      text-align: center;
    }
    .stat-single-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .stat-single-icon { color: #10b981; font-size: 16px; }
    .stat-single-value { font-size: 13.5px; font-weight: 800; color: #ffffff; }
    .stat-single-label { font-size: 10px; color: #94a3b8; }

    /* Article Card */
    .info-article-section {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 18px 16px;
      margin-bottom: 20px;
    }
    .info-article-title {
      font-family: "Montserrat", sans-serif;
      font-size: 16.5px;
      font-weight: 800;
      color: #024028;
      margin: 0 0 10px 0;
      overflow-wrap: anywhere;
    }
    .info-article-paragraph {
      font-size: 13.5px;
      line-height: 1.65;
      color: #334155;
      margin: 0 0 10px 0;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .info-list {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      color: #334155;
      line-height: 1.7;
      overflow-wrap: anywhere;
    }

    /* Related Apps */
    .related-title {
      font-family: "Montserrat", sans-serif;
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 18px 0 10px 0;
      text-align: center;
    }
    .rel-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      padding: 14px 18px;
      margin-bottom: 11px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.035);
      transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
    }
    .rel-card:hover {
      transform: translateY(-2px);
      border-color: #10b981;
      box-shadow: 0 10px 22px rgba(16, 185, 129, 0.12);
    }
    .rel-card-left { display: flex; align-items: center; gap: 15px; flex: 1; min-width: 0; }
    .rel-icon-link { display: block; width: 64px; height: 64px; flex-shrink: 0; }
    .rel-card img { width: 64px; height: 64px; border-radius: 16px; object-fit: cover; box-shadow: 0 4px 10px rgba(0, 0, 0, 0.09); }
    .rel-info { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
    .rel-title {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Montserrat", sans-serif;
      font-size: 18px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .rel-players {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13.5px;
      font-weight: 500;
      color: #64748b;
      line-height: 1.2;
      white-space: nowrap;
    }
    .rel-players i { color: #7c3aed; font-size: 14px; flex-shrink: 0; }
    .rel-bonus {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13.5px;
      font-weight: 600;
      color: #059669;
      line-height: 1.2;
      white-space: nowrap;
    }
    .rel-bonus i { color: #10b981; font-size: 14px; flex-shrink: 0; }
    .rel-dl-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      background: #10b981;
      color: #ffffff;
      font-size: 14.5px;
      font-weight: 600;
      padding: 11px 20px;
      border-radius: 13px;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
    }
    .rel-dl-btn:hover { background: #059669; transform: translateY(-1px); box-shadow: 0 6px 14px rgba(16, 185, 129, 0.35); }
    .rel-dl-btn i { font-size: 14px; }
    @media (max-width: 576px) {
      .rel-card { padding: 13px 14px; border-radius: 16px; gap: 10px; }
      .rel-card-left { gap: 12px; }
      .rel-icon-link, .rel-card img { width: 56px; height: 56px; border-radius: 14px; }
      .rel-title { font-size: 16px; }
      .rel-players, .rel-bonus { font-size: 12.5px; gap: 6px; }
      .rel-players i, .rel-bonus i { font-size: 12.5px; }
      .rel-dl-btn { font-size: 13px; padding: 10px 14px; border-radius: 11px; gap: 5px; }
      .rel-dl-btn i { font-size: 12.5px; }
    }

    /* Gold CTA Box */
    .gold-cta-box {
      margin-top: 22px;
      padding: 22px 16px;
      border-radius: 16px;
      background: linear-gradient(135deg, #064e3b 0%, #022c22 100%);
      border: 2px solid #ffcc00;
      text-align: center;
      color: #ffffff;
    }
    .gold-cta-box h3 { margin: 0 0 8px 0; color: #ffcc00; font-family: "Montserrat", sans-serif; font-size: 19px; }
    .gold-cta-box p { margin: 0 0 14px 0; font-size: 13px; color: #d1fae5; }
    .gold-cta-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: linear-gradient(135deg, #facc15 0%, #eab308 100%);
      color: #0b0f19;
      padding: 12px 24px;
      border-radius: 12px;
      font-weight: 900;
      font-size: 14px;
    }

    .subpage-footer {
      text-align: center;
      padding: 20px 14px 28px 14px;
      font-size: 12px;
      color: #64748b;
      border-top: 1px solid #e2e8f0;
      margin-top: 20px;
    }
    .subpage-footer a { color: #045235; font-weight: 600; margin: 0 6px; }
  </style>
</head>
<body>
  <header>
    <div class="custom-header">
      <a href="/" class="header-left">
        <img src="${esc(siteLogo)}" alt="${esc(brand)}" class="logo-img" />
        <span class="site-title">${esc(brand)}</span>
      </a>
      <a href="/" style="color:#ffcc00;font-size:12px;font-weight:700;"><i class="fa-solid fa-house"></i> All Apps</a>
    </div>
    <nav class="sub-nav">
      <a href="/"><i class="fa-solid fa-house"></i> Home</a>
      <a href="/new-apps/"><i class="fa-solid fa-fire"></i> New Apps</a>
      <a href="/all-diwa-rummy/"><i class="fa-solid fa-gem"></i> Diwa Rummy</a>
      <a href="/contact-us-2/"><i class="fa-solid fa-phone"></i> Contact</a>
      <a href="/disclaimer/"><i class="fa-solid fa-circle-info"></i> About</a>
      <a href="${esc(tgUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-paper-plane"></i> Telegram</a>
    </nav>
  </header>

  <main class="detail-main">
    <div class="app-hero-section">
      <img src="${esc(appIcon)}" alt="${esc(name)} Logo" class="app-hero-logo" />
      ${app.is_new ? '<span class="app-hero-badge">🔥 NEW RELEASE</span>' : ''}
      <h1 class="app-hero-title">${esc(name)}</h1>
    </div>

    <div class="app-description-section">
      <p class="sub-heading-main">Play ${esc(app.category || 'Rummy')}. Win Rewards!</p>
      <p class="sub-heading-secondary">
        Claim <span class="highlight-text">₹${esc(bonusAmt)} Sign Up Bonus</span> • Min Withdrawal <span class="highlight-text">₹${esc(wdAmt)}</span>
      </p>
    </div>

    <div class="action-buttons-container">
      <a href="${esc(dlUrl)}" target="_blank" rel="noopener noreferrer nofollow" class="btn-action btn-download">
        Download Now <i class="fa-solid fa-arrow-right"></i>
      </a>
      <a href="${esc(tgUrl)}" target="_blank" rel="noopener noreferrer" class="btn-action btn-telegram">
        <i class="fa-brands fa-telegram"></i> Join Our Telegram Channel
      </a>
    </div>

    <div class="stats-container-single-line">
      <div class="stats-flex-row">
        <div class="stat-single-item">
          <i class="fa-solid fa-users stat-single-icon"></i>
          <span class="stat-single-value">${esc(players)}</span>
          <span class="stat-single-label">Players</span>
        </div>
        <div class="stat-single-item">
          <i class="fa-solid fa-gift stat-single-icon"></i>
          <span class="stat-single-value">₹${esc(bonusAmt)}</span>
          <span class="stat-single-label">Bonus</span>
        </div>
        <div class="stat-single-item">
          <i class="fa-solid fa-star stat-single-icon"></i>
          <span class="stat-single-value">${esc(rating)} ★</span>
          <span class="stat-single-label">Rating</span>
        </div>
        <div class="stat-single-item">
          <i class="fa-solid fa-wallet stat-single-icon"></i>
          <span class="stat-single-value">₹${esc(wdAmt)}</span>
          <span class="stat-single-label">Min WD</span>
        </div>
      </div>
    </div>

    <article class="info-article-section">
      <h2 class="info-article-title">${esc(name)} 2026: App Information &amp; Referral Guide</h2>
      <p class="info-article-paragraph">${esc(desc)}</p>
      <ul class="info-list">
        <li><strong>App Name:</strong> ${esc(name)}</li>
        <li><strong>Category:</strong> ${esc(app.category || 'Rummy')}</li>
        <li><strong>Sign-Up Bonus:</strong> ₹${esc(bonusAmt)} (via official referral link)</li>
        <li><strong>Minimum Withdrawal:</strong> ₹${esc(wdAmt)} (UPI / Bank Account)</li>
        <li><strong>Eligibility:</strong> 18+ years only. Check local state laws before playing.</li>
      </ul>
    </article>

    ${relatedHtml ? `<h3 class="related-title">🔥 More Popular Yono Rummy Apps</h3>${relatedHtml}` : ''}

    <div class="gold-cta-box">
      <h3>Ready to Try ${esc(name)}?</h3>
      <p>Use the official referral link below to register and claim your ₹${esc(bonusAmt)} welcome bonus.</p>
      <a href="${esc(dlUrl)}" target="_blank" rel="noopener noreferrer nofollow" class="gold-cta-btn">
        <i class="fa-solid fa-download"></i> Download ${esc(name)}
      </a>
    </div>
  </main>

  <footer class="subpage-footer">
    <div>
      <a href="/">Home</a> |
      <a href="/new-apps/">New Apps</a> |
      <a href="/all-diwa-rummy/">All Diwa Rummy</a> |
      <a href="/contact-us-2/">Contact</a> |
      <a href="/disclaimer/">About &amp; Disclaimer</a>
    </div>
    <p style="margin:10px 0 0 0;">${esc(settings.footer_copyright || '© 2026 AL YONO RUMMY. For informational purposes only. 18+ Only.')}</p>
  </footer>
  <script src="/assets/js/pwa.js?v=1" defer></script>
</body>
</html>`;
}

module.exports = { renderAppDetailPage };
