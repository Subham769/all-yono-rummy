/* =====================================================================
 * AL YONO RUMMY - SUBPAGE LIVE SYNC HELPER
 * Connects detail pages, /new-apps, /all-diwa-rummy, /contact-us-2,
 * and /disclaimer to backend API so Admin Panel edits apply everywhere!
 * ZERO secrets in frontend.
 * ===================================================================== */

(function () {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImg(url) {
    const u = String(url || '').trim();
    if (!u) return '../assets/images/logo.jpeg';
    if (/^https?:\/\//i.test(u) || u.startsWith('/')) return u;
    return '../' + u.replace(/^\.\//, '');
  }

  function getCurrentSlug() {
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (!parts.length) return '';
    const last = parts[parts.length - 1];
    if (last === 'index.html' && parts.length >= 2) return parts[parts.length - 2];
    return last;
  }

  async function syncSiteSettings() {
    try {
      const res = await fetch('/api/site');
      if (!res.ok) return;
      const data = await res.json();
      const s = data.settings || {};
      if (s.telegram_url) {
        document.querySelectorAll('a[href*="t.me/"]').forEach((a) => {
          a.href = s.telegram_url;
        });
      }
      if (s.footer_copyright) {
        const fp = document.querySelector('.subpage-footer p');
        if (fp) fp.textContent = s.footer_copyright;
      }
    } catch {
      // ignore offline
    }
  }

  async function syncAppDetailPage(slug) {
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(slug)}`);
      if (!res.ok) return;
      const data = await res.json();
      const app = data.app;
      if (!app) return;

      const trackUrl = `/go/${encodeURIComponent(app.slug)}`;
      // Update main Download buttons (both modern & legacy detail pages)
      document.querySelectorAll('.legacy-dl-btn, a.btn-download, a.download-btn, a[href*="code="], a[href*="pid="]').forEach((a) => {
        if (a.closest('.app-banner-wrapper')) return; // don't override related banners
        if (/t\.me\//i.test(a.getAttribute('href') || '')) return;
        a.href = trackUrl;
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer nofollow');
      });

      // Legacy page title / icon live sync
      const legacyTitle = document.querySelector('.legacy-title');
      if (legacyTitle && app.name) legacyTitle.textContent = app.name;
      const legacyIcon = document.querySelector('.legacy-app-icon');
      if (legacyIcon && app.icon_url) legacyIcon.src = safeImg(app.icon_url);
    } catch {
      // ignore
    }
  }

  async function injectLiveAppsGrid(slug) {
    const filter = slug === 'new-apps' ? 'new' : slug === 'all-diwa-rummy' ? 'diwa' : '';
    if (!filter) return;
    try {
      const res = await fetch(`/api/apps?filter=${filter}`);
      if (!res.ok) return;
      const data = await res.json();
      const apps = data.apps || [];
      if (!apps.length) return;

      const main = document.querySelector('main.subpage-main');
      if (!main) return;

      const section = document.createElement('section');
      section.style.cssText = 'max-width:960px;margin:18px auto 8px auto;padding:0 8px;width:100%;';
      section.innerHTML = `
        <h3 style="font-family:Montserrat,sans-serif;font-size:18px;font-weight:800;color:#024028;text-align:center;margin:0 0 14px 0;">
          ${filter === 'new' ? '🔥 Live Updated New Apps' : '⭐ Live Updated Diwa Rummy Apps'} (${apps.length})
        </h3>
        <div style="display:flex;flex-direction:column;gap:11px;">
          ${apps.map((a) => {
            const href = `/${encodeURIComponent(a.detail_page_slug || a.slug)}/index.html`;
            const playersLabel = `${String(a.players_count || '150.0K').replace(/\s*players$/i, '')} players`;
            const bonusLabel = a.bonus_amount ? `Signup Bonus ₹${a.bonus_amount}` : String(a.bonus_text || '').replace(/^🎁\s*/, '');
            return `
            <div class="app-banner-wrapper" style="margin:0;">
              <div class="app-banner-card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;padding:14px 18px;box-shadow:0 4px 12px rgba(0,0,0,0.035);">
                <div class="app-banner-info" style="display:flex;align-items:center;gap:14px;flex:1;min-width:0;">
                  <a href="${esc(href)}" style="flex-shrink:0;">
                    <img src="${esc(safeImg(a.icon_url))}" alt="${esc(a.name)}" class="app-banner-logo" style="width:62px;height:62px;border-radius:15px;object-fit:cover;display:block;" loading="lazy" />
                  </a>
                  <div class="app-banner-details" style="min-width:0;display:flex;flex-direction:column;gap:4px;">
                    <h2 class="app-banner-title" style="margin:0;font-size:17px;font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><a href="${esc(href)}" style="color:inherit;text-decoration:none;">${esc(a.name)}</a></h2>
                    <div class="app-banner-meta" style="display:flex;align-items:center;gap:7px;font-size:13px;font-weight:500;color:#64748b;white-space:nowrap;">
                      <i class="fa-solid fa-user-group" style="color:#7c3aed;font-size:13.5px;"></i>
                      <span>${esc(playersLabel)}</span>
                    </div>
                    <div class="app-banner-bonus" style="display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:#059669;white-space:nowrap;">
                      <i class="fa-solid fa-gift" style="color:#10b981;font-size:13.5px;"></i>
                      <span>${esc(bonusLabel)}</span>
                    </div>
                  </div>
                </div>
                <a href="${esc(href)}" class="app-banner-btn" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;background:#10b981;color:#ffffff;font-size:14px;font-weight:600;padding:10px 18px;border-radius:12px;white-space:nowrap;text-decoration:none;flex-shrink:0;">
                  <span>Download</span>
                  <i class="fa-solid fa-arrow-down"></i>
                </a>
              </div>
            </div>`;
          }).join('')}
        </div>
      `;
      main.appendChild(section);
    } catch {
      // ignore
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const slug = getCurrentSlug();
    syncSiteSettings();
    if (slug === 'all-diwa-rummy') {
      injectLiveAppsGrid(slug);
    } else if (slug && slug !== 'new-apps' && slug !== 'contact-us-2' && slug !== 'disclaimer') {
      syncAppDetailPage(slug);
    }
  });
})();
