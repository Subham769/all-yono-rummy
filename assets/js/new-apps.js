/* =====================================================================
 * AL YONO RUMMY - DYNAMIC /new-apps/ PAGE LOADER
 * Shows ONLY apps enabled for New Apps Page (is_new=true) in Admin/Supabase!
 * ===================================================================== */

(function () {
  'use strict';

  let allApps = [];
  let newApps = [];
  let activeFilter = 'new';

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

  function detailUrl(app) {
    const slug = app.detail_page_slug || app.slug;
    return `/${encodeURIComponent(slug)}/index.html`;
  }

  function renderPodium(apps) {
    const wrap = document.getElementById('liveTopPodium');
    if (!wrap) return;
    if (!apps.length) {
      wrap.innerHTML = '<p style="text-align:center;color:#64748b;width:100%;">No apps selected for New Apps Page yet. Turn them ON inside /admin → New Apps Page.</p>';
      return;
    }
    // Highest rank_order (newest app) appears as ★ NO 1 on the podium!
    const top3 = [...apps].sort((a, b) => (b.rank_order || 0) - (a.rank_order || 0)).slice(0, 3);
    // Display order: NO 2 (left), NO 1 (center featured), NO 3 (right)
    const slots = [
      { app: top3[1], cls: 'app-card', badgeCls: 'badge-no2', label: 'NO 2', featured: false },
      { app: top3[0], cls: 'app-card featured-card', badgeCls: 'badge-no1', label: '★ NO 1', featured: true },
      { app: top3[2], cls: 'app-card', badgeCls: 'badge-no3', label: 'NO 3', featured: false },
    ].filter((s) => Boolean(s.app));

    wrap.innerHTML = slots.map((s) => {
      const a = s.app;
      const href = detailUrl(a);
      return `
        <div class="${s.cls}"${s.featured ? ' id="spin-rummy-card"' : ''}>
          <div class="card-badge ${s.badgeCls}">${s.label}</div>
          <div class="${s.featured ? 'sr-logo-wrapper' : 'app-icon-wrapper'}">
            ${s.featured ? '<div class="sr-new-ribbon">NEW</div>' : ''}
            <img src="${esc(safeImg(a.icon_url))}" alt="${esc(a.name)}" class="app-icon" loading="lazy" />
          </div>
          <h3 class="app-title">${esc(a.name)}</h3>
          <a href="${esc(href)}" class="download-btn">↓ DOWNLOAD</a>
        </div>
      `;
    }).join('');
  }

  function renderCards() {
    const container = document.getElementById('liveNewAppsList');
    if (!container) return;

    let rows = [];
    if (activeFilter === 'high_bonus') {
      rows = [...newApps].sort((a, b) => (b.bonus_amount || 0) - (a.bonus_amount || 0));
    } else if (activeFilter === 'new') {
      rows = [...newApps].sort((a, b) => (b.rank_order || 0) - (a.rank_order || 0));
    } else if (activeFilter === 'diwa') {
      rows = allApps.filter((a) => a.is_diwa);
    } else if (activeFilter === 'top_rated') {
      rows = newApps.filter((a) => a.is_top_rated);
      if (!rows.length) rows = [...newApps].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else {
      rows = [...allApps].sort((a, b) => (b.rank_order || 0) - (a.rank_order || 0));
    }

    if (!rows.length) {
      const msg = activeFilter === 'diwa'
        ? 'No Diwa apps found in database.'
        : 'No apps currently enabled for New Apps Page. Enable apps in <strong>/admin → New Apps Page</strong>.';
      container.innerHTML = `<div style="text-align:center;padding:30px 16px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:14px;color:#475569;font-size:14px;">${msg}</div>`;
      return;
    }

    container.innerHTML = rows.map((a) => {
      const href = detailUrl(a);
      const playersLabel = `${String(a.players_count || '150.0K').replace(/\s*players$/i, '')} players`;
      const bonusLabel = a.bonus_amount ? `Signup Bonus ₹${a.bonus_amount}` : String(a.bonus_text || '').replace(/^🎁\s*/, '');
      return `
        <div class="app-banner-wrapper">
          <div class="app-banner-card">
            <div class="app-banner-info">
              <a href="${esc(href)}">
                <img src="${esc(safeImg(a.icon_url))}" alt="${esc(a.name)}" class="app-banner-logo" loading="lazy" />
              </a>
              <div class="app-banner-details">
                <h2 class="app-banner-title"><a href="${esc(href)}" style="color:inherit;text-decoration:none;">${esc(a.name)}</a></h2>
                <div class="app-banner-meta">
                  <i class="fa-solid fa-user-group"></i>
                  <span>${esc(playersLabel)}</span>
                </div>
                <div class="app-banner-bonus">
                  <i class="fa-solid fa-gift"></i>
                  <span>${esc(bonusLabel)}</span>
                </div>
              </div>
            </div>
            <a href="${esc(href)}" class="app-banner-btn">
              <span>Download</span>
              <i class="fa-solid fa-arrow-down"></i>
            </a>
          </div>
        </div>
      `;
    }).join('');
  }

  function initFilterButtons() {
    document.querySelectorAll('.filter-bar-wrapper button.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-bar-wrapper button.filter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilter = btn.dataset.filterBtn || 'new';
        renderCards();
      });
    });
  }

  async function boot() {
    initFilterButtons();
    try {
      const res = await fetch('/api/apps', { cache: 'no-store' });
      const data = await res.json();
      allApps = data.apps || [];
      newApps = allApps.filter((a) => a.is_new);
      renderPodium(newApps);
      renderCards();
    } catch (err) {
      const container = document.getElementById('liveNewAppsList');
      if (container) {
        container.innerHTML = '<div style="text-align:center;padding:24px;color:#b91c1c;">Failed to load new apps from database.</div>';
      }
      console.error('Failed loading /new-apps:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
