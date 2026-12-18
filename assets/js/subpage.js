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
      section.style.cssText = 'max-width:960px;margin:18px auto 8px auto;padding:0 12px;width:100%;';
      section.innerHTML = `
        <h3 style="font-family:Montserrat,sans-serif;font-size:18px;font-weight:800;color:#024028;text-align:center;margin:0 0 14px 0;">
          ${filter === 'new' ? '🔥 Live Updated New Apps' : '⭐ Live Updated Diwa Rummy Apps'} (${apps.length})
        </h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;">
          ${apps.map((a) => `
            <div style="display:flex;align-items:center;gap:12px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
              <img src="${esc(safeImg(a.icon_url))}" alt="${esc(a.name)}" style="width:52px;height:52px;border-radius:11px;object-fit:cover;flex-shrink:0;" loading="lazy" />
              <div style="flex:1;min-width:0;">
                <div style="font-weight:800;font-size:13.5px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(a.name)}</div>
                <div style="font-size:11.5px;font-weight:700;color:#dc2626;">${esc(a.bonus_text)}</div>
                <div style="font-size:11px;font-weight:600;color:#2563eb;">${esc(a.min_withdrawal)}</div>
              </div>
              <a href="/go/${encodeURIComponent(a.slug)}" target="_blank" rel="noopener noreferrer nofollow" style="background:#000000;color:#ffffff;font-size:11px;font-weight:700;padding:8px 12px;border-radius:6px;white-space:nowrap;text-decoration:none;">Download</a>
            </div>
          `).join('')}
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
    if (slug === 'new-apps' || slug === 'all-diwa-rummy') {
      injectLiveAppsGrid(slug);
    } else if (slug && slug !== 'contact-us-2' && slug !== 'disclaimer') {
      syncAppDetailPage(slug);
    }
  });
})();
