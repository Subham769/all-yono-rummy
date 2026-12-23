/* =====================================================================
 * AL YONO RUMMY - ADMIN PANEL CLIENT JS
 * ZERO SECRETS HERE: No Supabase keys, no PINs, no auth bypass!
 * All authentication & database operations run strictly on backend.
 * ===================================================================== */

(function () {
  'use strict';

  const state = {
    apps: [],
    settings: {},
    featureTabs: [],
    guideTabs: [],
    faqs: [],
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, isError = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (isError ? ' error' : '');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  let activeRequests = 0;
  let activeOverlayCount = 0;

  function beginLoading(label = '', showOverlay = false) {
    activeRequests += 1;
    const bar = $('#topLoadingBar');
    if (bar) bar.classList.remove('hidden');
    if (showOverlay) {
      activeOverlayCount += 1;
      const ov = $('#savingOverlay');
      const txt = $('#savingText');
      if (txt) txt.textContent = label || 'Saving...';
      if (ov) ov.classList.remove('hidden');
    }
  }

  function endLoading(showOverlay = false) {
    activeRequests = Math.max(0, activeRequests - 1);
    if (activeRequests === 0) {
      const bar = $('#topLoadingBar');
      if (bar) bar.classList.add('hidden');
    }
    if (showOverlay) {
      activeOverlayCount = Math.max(0, activeOverlayCount - 1);
      if (activeOverlayCount === 0) {
        const ov = $('#savingOverlay');
        if (ov) ov.classList.add('hidden');
      }
    }
  }

  async function withButtonLoading(btn, loadingLabel, fn) {
    if (!btn) return fn();
    const prevHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${esc(loadingLabel)}`;
    try {
      return await fn();
    } finally {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  }

  async function api(url, opts = {}) {
    const method = String(opts.method || 'GET').toUpperCase();
    const isMutation = method !== 'GET';
    const overlayLabel = opts.loadingText || (
      method === 'DELETE' ? 'Deleting...' :
      url.includes('/set-popup') ? 'Updating Popup App...' :
      url.includes('/change-pin') ? 'Updating 4-Digit PIN...' :
      url.includes('/seo-files/regenerate') ? 'Syncing Sitemap & LLM XML...' :
      url.includes('/seed') ? 'Re-seeding Database...' :
      url.includes('/login') ? 'Verifying PIN...' :
      url.includes('/logout') ? 'Locking Admin...' :
      method === 'POST' ? 'Saving...' :
      method === 'PUT' ? 'Updating...' : 'Loading...'
    );
    const showOverlay = opts.overlay !== undefined ? Boolean(opts.overlay) : isMutation;
    beginLoading(overlayLabel, showOverlay);
    try {
      const fetchOpts = { ...opts };
      delete fetchOpts.loadingText;
      delete fetchOpts.overlay;
      const res = await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) },
        ...fetchOpts,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && url !== '/api/admin/login' && url !== '/api/admin/change-pin') {
        lockUI('Session expired. Please enter your 4-digit PIN.');
        throw new Error(data.error || 'Unauthorized');
      }
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    } finally {
      endLoading(showOverlay);
    }
  }

  function resolveIconPreview(src) {
    if (!src) return '/assets/images/logo.jpeg';
    if (/^https?:\/\//i.test(src)) return src;
    if (src.startsWith('/')) return src;
    return '/' + src.replace(/^\.\//, '');
  }

  // ===== PIN LOCK SCREEN =====
  const pinBoxes = $$('.pin-box');

  function getEnteredPin() {
    return pinBoxes.map((b) => b.value.trim()).join('');
  }

  function clearPinBoxes() {
    pinBoxes.forEach((b) => { b.value = ''; });
    if (pinBoxes[0]) pinBoxes[0].focus();
  }

  function lockUI(errMsg = '') {
    $('#adminShell').classList.add('hidden');
    $('#pinScreen').classList.remove('hidden');
    $('#pinError').textContent = errMsg;
    clearPinBoxes();
  }

  function unlockUI() {
    $('#pinScreen').classList.add('hidden');
    $('#adminShell').classList.remove('hidden');
    $('#pinError').textContent = '';
    loadAllData();
  }

  pinBoxes.forEach((box, idx) => {
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').slice(0, 1);
      if (box.value && idx < pinBoxes.length - 1) {
        pinBoxes[idx + 1].focus();
      }
      if (getEnteredPin().length === 4) {
        $('#pinForm').requestSubmit();
      }
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && idx > 0) {
        pinBoxes[idx - 1].focus();
      }
    });
    box.addEventListener('paste', (e) => {
      const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 4);
      if (digits.length === 4) {
        e.preventDefault();
        pinBoxes.forEach((b, i) => { b.value = digits[i]; });
        $('#pinForm').requestSubmit();
      }
    });
  });

  $('#pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = getEnteredPin();
    if (!/^\d{4}$/.test(pin)) {
      $('#pinError').textContent = 'Please enter all 4 digits.';
      return;
    }
    const btn = $('#pinSubmitBtn');
    $('#pinError').textContent = '';
    try {
      await withButtonLoading(btn, 'Verifying PIN...', () =>
        api('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ pin }),
          loadingText: 'Verifying 4-Digit PIN...',
        })
      );
      unlockUI();
    } catch (err) {
      $('#pinError').textContent = err.message;
      const card = document.querySelector('.pin-card');
      if (card) {
        card.classList.remove('shake');
        void card.offsetWidth;
        card.classList.add('shake');
      }
      clearPinBoxes();
    }
  });

  $('#logoutBtn').addEventListener('click', async () => {
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    lockUI('');
  });

  // ===== SIDEBAR NAVIGATION =====
  const pageTitles = {
    dashboard: 'Dashboard',
    apps: 'Applications (Referral Links)',
    newapps: 'New Apps Page (/new-apps/)',
    settings: 'Site & Branding',
    seo: 'SEO & Ranking',
    notices: 'Notices & Legal',
    tabs: 'Feature & Guide Tabs',
    faqs: 'Manage FAQs',
    security: 'PIN & Database',
  };

  function openSidebar() {
    $('#sidebar').classList.add('open');
    const bd = $('#sidebarBackdrop');
    if (bd) bd.classList.remove('hidden');
    if (window.innerWidth <= 900) document.body.style.overflow = 'hidden';
  }
  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    const bd = $('#sidebarBackdrop');
    if (bd) bd.classList.add('hidden');
    document.body.style.overflow = '';
  }

  $$('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      $$('.nav-item').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      $$('.admin-section').forEach((s) => s.classList.remove('active'));
      const section = $('#tab-' + tab);
      if (section) section.classList.add('active');
      $('#pageHeading').textContent = pageTitles[tab] || 'Admin';
      closeSidebar();
    });
  });

  $('#mobileMenuBtn').addEventListener('click', () => {
    if ($('#sidebar').classList.contains('open')) closeSidebar();
    else openSidebar();
  });
  if ($('#sidebarCloseBtn')) $('#sidebarCloseBtn').addEventListener('click', closeSidebar);
  if ($('#sidebarBackdrop')) $('#sidebarBackdrop').addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#sidebar').classList.contains('open')) closeSidebar();
  });

  $('#refreshBtn').addEventListener('click', (e) => {
    withButtonLoading(e.currentTarget, 'Refreshing...', () => loadAllData(true));
  });

  // ===== LOAD ALL ADMIN DATA =====
  async function loadAllData(notify = false) {
    try {
      const [dash, appsRes, settingsRes, faqsRes] = await Promise.all([
        api('/api/admin/dashboard'),
        api('/api/admin/apps'),
        api('/api/admin/settings'),
        api('/api/admin/faqs'),
      ]);

      renderDashboard(dash);
      state.apps = appsRes.apps || [];
      renderAppsTable();
      renderNewAppsManager();

      state.settings = settingsRes.settings || {};
      state.featureTabs = settingsRes.feature_tabs || [];
      state.guideTabs = settingsRes.guide_tabs || [];
      populateSettingsForms();
      renderTabEditors();

      state.faqs = faqsRes.faqs || [];
      renderFaqs();

      if (notify) showToast('Data refreshed.');
    } catch (err) {
      if (err.message !== 'Unauthorized') {
        showToast(err.message, true);
      }
    }
  }

  // ===== DASHBOARD =====
  function renderDashboard(dash) {
    $('#stTotalApps').textContent = dash.total_apps ?? 0;
    $('#stActiveApps').textContent = dash.active_apps ?? 0;
    $('#stNewApps').textContent = dash.new_apps ?? 0;
    $('#stDiwaApps').textContent = dash.diwa_apps ?? 0;
    $('#stSliderApps').textContent = dash.slider_apps ?? 0;
    $('#stTotalClicks').textContent = dash.total_clicks ?? 0;

    const badge = $('#dbModeBadge');
    const isMob = window.innerWidth <= 640;
    if (dash.db_mode === 'supabase') {
      badge.textContent = isMob ? 'Supabase' : 'DB: Supabase PostgreSQL';
      badge.classList.remove('local');
    } else {
      badge.textContent = isMob ? 'Local DB' : 'DB: Local Dev Store';
      badge.classList.add('local');
    }
    $('#secDbMode').textContent = dash.db_mode === 'supabase' ? 'Supabase PostgreSQL (Live)' : 'Local JSON Dev Store (Configure Supabase in backend .env for production)';

    const topBody = $('#topAppsTable');
    topBody.innerHTML = (dash.top_apps || []).map((a) => `
      <tr>
        <td><strong>${esc(a.name)}</strong></td>
        <td><span class="pill green">${esc(a.clicks)}</span></td>
        <td><a class="ref-link-cell" href="${esc(a.referral_url)}" target="_blank" rel="noopener noreferrer" title="${esc(a.referral_url)}">${esc(a.referral_url)}</a></td>
      </tr>
    `).join('') || '<tr><td colspan="3" style="color:#94a3b8;">No apps yet.</td></tr>';

    const recBody = $('#recentClicksTable');
    recBody.innerHTML = (dash.recent_clicks || []).map((c) => `
      <tr>
        <td>${esc(c.app_name)}</td>
        <td style="color:#94a3b8;">${new Date(c.clicked_at).toLocaleString()}</td>
      </tr>
    `).join('') || '<tr><td colspan="2" style="color:#94a3b8;">No clicks recorded yet.</td></tr>';
  }

  // ===== APPS TABLE & FILTERS =====
  function renderAppsTable() {
    const q = ($('#appSearch').value || '').toLowerCase().trim();
    const filter = $('#appFilter').value;
    let rows = [...state.apps];
    if (q) {
      rows = rows.filter((a) =>
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.slug || '').toLowerCase().includes(q) ||
        String(a.category || '').toLowerCase().includes(q)
      );
    }
    if (filter === 'new') rows = rows.filter((a) => a.is_new);
    if (filter === 'diwa') rows = rows.filter((a) => a.is_diwa);
    if (filter === 'slider') rows = rows.filter((a) => a.is_slider);
    if (filter === 'top_rated') rows = rows.filter((a) => a.is_top_rated);
    if (filter === 'popup') rows = rows.filter((a) => a.is_popup);
    if (filter === 'high_bonus') rows.sort((a, b) => (b.bonus_amount || 0) - (a.bonus_amount || 0));
    else rows.sort((a, b) => (a.rank_order || 0) - (b.rank_order || 0));

    // Update active popup status banner
    const activePopup = state.apps.find((a) => a.is_popup);
    const pBanner = $('#popupStatusBanner');
    if (pBanner) {
      if (activePopup) {
        pBanner.classList.remove('hidden');
        $('#popupStatusIcon').src = resolveIconPreview(activePopup.icon_url);
        $('#popupStatusName').textContent = activePopup.name;
        $('#popupStatusBonus').textContent = `${activePopup.bonus_text} • ${activePopup.min_withdrawal}`;
      } else {
        pBanner.classList.add('hidden');
      }
    }

    const tbody = $('#appsTableBody');
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:24px;">No applications match your filter.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((a) => {
      const flags = [
        a.is_popup ? '<span class="pill popup">🔥 POPUP</span>' : '',
        a.is_new ? '<span class="pill gold">NEW</span>' : '',
        a.is_diwa ? '<span class="pill blue">DIWA</span>' : '',
        a.is_slider ? '<span class="pill green">SLIDER</span>' : '',
        a.is_top_rated ? '<span class="pill">TOP</span>' : '',
      ].filter(Boolean).join('');
      return `
        <tr>
          <td><strong>${esc(a.rank_order)}</strong></td>
          <td><img src="${esc(resolveIconPreview(a.icon_url))}" class="app-thumb" alt="${esc(a.name)}" loading="lazy" /></td>
          <td>
            <div style="font-weight:700;">${esc(a.name)}</div>
            <div style="font-size:11.5px;color:#94a3b8;">/${esc(a.slug)}</div>
          </td>
          <td>
            <div style="color:#fca5a5;font-weight:700;">₹${esc(a.bonus_amount)}</div>
            <div style="font-size:11.5px;color:#93c5fd;">Min ₹${esc(a.min_withdrawal_amount)}</div>
          </td>
          <td>
            <div style="font-size:12px;margin-bottom:3px;">${esc(a.category)}</div>
            <div>${flags}</div>
          </td>
          <td><span class="pill green">${esc(a.clicks || 0)}</span></td>
          <td>${a.is_active !== false ? '<span class="pill green">Active</span>' : '<span class="pill red">Hidden</span>'}</td>
          <td>
            <div class="action-btns">
              <button class="icon-btn ${a.is_popup ? 'popup-active' : ''}" data-set-popup="${esc(a.id)}" data-name="${esc(a.name)}" title="${a.is_popup ? 'Active Homepage Popup' : 'Set as Homepage Popup'}"><i class="fa-solid fa-bolt"></i></button>
              <button class="icon-btn ${a.is_new ? 'new-active' : ''}" data-toggle-new="${esc(a.id)}" data-new="${a.is_new ? '1' : '0'}" data-name="${esc(a.name)}" title="${a.is_new ? 'Shown on /new-apps/ (click to remove)' : 'Add to /new-apps/ page'}"><i class="fa-solid fa-fire"></i></button>
              <a class="icon-btn" href="${esc(a.referral_url)}" target="_blank" rel="noopener noreferrer" title="Open Referral Link"><i class="fa-solid fa-up-right-from-square"></i></a>
              <button class="icon-btn" data-toggle-app="${esc(a.id)}" data-active="${a.is_active !== false ? '1' : '0'}" title="${a.is_active !== false ? 'Hide App' : 'Show App'}"><i class="fa-solid ${a.is_active !== false ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
              <button class="icon-btn" data-edit-app="${esc(a.id)}" title="Edit"><i class="fa-solid fa-pen"></i></button>
              <button class="icon-btn del" data-del-app="${esc(a.id)}" data-name="${esc(a.name)}" title="Delete"><i class="fa-solid fa-trash"></i></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-set-popup]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await api(`/api/admin/apps/${encodeURIComponent(btn.dataset.setPopup)}/set-popup`, { method: 'POST' });
          showToast(res.message || `${btn.dataset.name} set as popup!`);
          loadAllData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
    tbody.querySelectorAll('[data-toggle-new]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextNew = btn.dataset.new !== '1';
        try {
          await api(`/api/admin/apps/${encodeURIComponent(btn.dataset.toggleNew)}`, {
            method: 'PUT',
            body: JSON.stringify({ is_new: nextNew }),
            loadingText: nextNew ? `Adding ${btn.dataset.name} to /new-apps/...` : `Removing ${btn.dataset.name} from /new-apps/...`,
          });
          showToast(nextNew ? `${btn.dataset.name} added to /new-apps/!` : `${btn.dataset.name} removed from /new-apps/.`);
          loadAllData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
    tbody.querySelectorAll('[data-toggle-app]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.active !== '1';
        try {
          await api(`/api/admin/apps/${encodeURIComponent(btn.dataset.toggleApp)}`, {
            method: 'PUT',
            body: JSON.stringify({ is_active: nextActive }),
          });
          showToast(nextActive ? 'App is now visible.' : 'App hidden from site.');
          loadAllData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
    tbody.querySelectorAll('[data-edit-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const app = state.apps.find((x) => x.id === btn.dataset.editApp);
        if (app) openAppModal(app);
      });
    });
    tbody.querySelectorAll('[data-del-app]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`Delete "${btn.dataset.name}"? All remaining apps will be automatically renumbered 1, 2, 3...`)) return;
        try {
          const res = await api(`/api/admin/apps/${encodeURIComponent(btn.dataset.delApp)}`, {
            method: 'DELETE',
            loadingText: `Deleting ${btn.dataset.name} & renumbering...`,
          });
          if (Array.isArray(res.apps)) {
            state.apps = res.apps;
            renderAppsTable();
            renderNewAppsManager();
          }
          showToast('Application deleted & numbers updated sequentially!');
          loadAllData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  }

  $('#appSearch').addEventListener('input', renderAppsTable);
  $('#appFilter').addEventListener('change', renderAppsTable);

  // ===== NEW APPS PAGE MANAGER (/new-apps/index.html) =====
  function renderNewAppsManager() {
    const grid = $('#newAppsManagerGrid');
    if (!grid) return;
    const countEl = $('#newAppsCountPill');
    const selectedCount = state.apps.filter((a) => a.is_new && a.is_active !== false).length;
    if (countEl) countEl.textContent = `${selectedCount} on /new-apps/`;

    const q = ($('#newAppsSearch')?.value || '').toLowerCase().trim();
    let list = [...state.apps].sort((a, b) => {
      if (Boolean(b.is_new) !== Boolean(a.is_new)) return b.is_new ? 1 : -1;
      return (b.rank_order || 0) - (a.rank_order || 0);
    });
    if (q) {
      list = list.filter((a) =>
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.slug || '').toLowerCase().includes(q) ||
        String(a.category || '').toLowerCase().includes(q)
      );
    }

    if (!list.length) {
      grid.innerHTML = '<p style="color:#94a3b8;grid-column:1/-1;text-align:center;">No matching apps found.</p>';
      return;
    }

    grid.innerHTML = list.map((a) => `
      <div class="na-toggle-card ${a.is_new ? 'is-on' : ''}">
        <img src="${esc(resolveIconPreview(a.icon_url))}" alt="${esc(a.name)}" loading="lazy" />
        <div class="na-card-meta">
          <strong>${esc(a.name)}</strong>
          <span>#${esc(a.rank_order)} • ₹${esc(a.bonus_amount)} bonus${a.is_active === false ? ' • Hidden' : ''}</span>
        </div>
        <button type="button" class="na-switch-btn ${a.is_new ? 'on' : ''}" data-na-toggle="${esc(a.id)}" data-na-next="${a.is_new ? '0' : '1'}" data-na-name="${esc(a.name)}">
          ${a.is_new ? 'ON ✓' : 'OFF'}
        </button>
      </div>
    `).join('');

    grid.querySelectorAll('[data-na-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextVal = btn.dataset.naNext === '1';
        try {
          await api(`/api/admin/apps/${encodeURIComponent(btn.dataset.naToggle)}`, {
            method: 'PUT',
            body: JSON.stringify({ is_new: nextVal }),
            loadingText: nextVal ? `Adding ${btn.dataset.naName} to /new-apps/...` : `Removing ${btn.dataset.naName} from /new-apps/...`,
          });
          showToast(nextVal ? `${btn.dataset.naName} added to /new-apps/!` : `${btn.dataset.naName} removed from /new-apps/.`);
          loadAllData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  }

  if ($('#newAppsSearch')) {
    $('#newAppsSearch').addEventListener('input', renderNewAppsManager);
  }

  // ===== APP MODAL (ADD / EDIT) =====
  const appModal = $('#appModal');
  function openAppModal(app = null) {
    $('#appModalTitle').textContent = app ? `Edit: ${app.name}` : 'Add New Application';
    $('#appId').value = app ? app.id : '';
    $('#appName').value = app ? app.name : '';
    $('#appSlug').value = app ? app.slug : '';
    $('#appRefUrl').value = app ? app.referral_url : '';
    $('#appIconUrl').value = app ? app.icon_url : 'assets/images/logo.jpeg';
    $('#appIconPreview').src = resolveIconPreview($('#appIconUrl').value);
    if ($('#appIconFile')) $('#appIconFile').value = '';
    setIconStatus('PNG, JPG, WebP, GIF (max 2 MB)', '');
    const nextNum = state.apps.length
      ? Math.max(...state.apps.map((x) => Number(x.rank_order) || 0)) + 1
      : 1;
    $('#appRank').value = app ? app.rank_order : nextNum;
    $('#appCategory').value = app ? app.category : 'Rummy';
    $('#appBonusAmt').value = app ? app.bonus_amount : 50;
    $('#appBonusText').value = app ? app.bonus_text : '🎁 Sign Up Bonus ₹50';
    $('#appWdAmt').value = app ? app.min_withdrawal_amount : 100;
    $('#appWdText').value = app ? app.min_withdrawal : 'Min Withdrawal ₹100';
    $('#appPlayers').value = app ? app.players_count : '150.0K';
    $('#appRating').value = app ? app.rating : 4.6;
    $('#appDetailSlug').value = app ? (app.detail_page_slug || '') : '';
    $('#appDesc').value = app ? (app.description || '') : '';
    $('#appActive').checked = app ? app.is_active !== false : true;
    $('#appNew').checked = app ? Boolean(app.is_new) : true;
    $('#appDiwa').checked = app ? Boolean(app.is_diwa) : false;
    $('#appSlider').checked = app ? Boolean(app.is_slider) : false;
    $('#appTopRated').checked = app ? Boolean(app.is_top_rated) : false;
    $('#appPopup').checked = app ? Boolean(app.is_popup) : false;
    appModal.classList.remove('hidden');
  }

  function closeAppModal() { appModal.classList.add('hidden'); }
  $('#addAppBtn').addEventListener('click', () => openAppModal(null));
  $('#closeAppModal').addEventListener('click', closeAppModal);
  $('#cancelAppModal').addEventListener('click', closeAppModal);

  $('#appName').addEventListener('input', () => {
    if (!$('#appId').value) {
      $('#appSlug').value = $('#appName').value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }
  });
  $('#appBonusAmt').addEventListener('input', () => {
    $('#appBonusText').value = `🎁 Sign Up Bonus ₹${$('#appBonusAmt').value || 0}`;
  });
  $('#appWdAmt').addEventListener('input', () => {
    $('#appWdText').value = `Min Withdrawal ₹${$('#appWdAmt').value || 100}`;
  });
  function setIconStatus(msg, cls = '') {
    const el = $('#appIconUploadStatus');
    if (!el) return;
    el.textContent = msg;
    el.className = 'icon-upload-status' + (cls ? ` ${cls}` : '');
  }

  // Client-side resize & compress (keeps PNG/WebP transparency, makes phone photos tiny & fast!)
  function compressIconFile(file, maxSize = 256) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const outMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
          const outDataUrl = outMime === 'image/jpeg'
            ? canvas.toDataURL('image/jpeg', 0.88)
            : canvas.toDataURL('image/png');
          resolve(outDataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  $('#appIconUrl').addEventListener('input', () => {
    $('#appIconPreview').src = resolveIconPreview($('#appIconUrl').value.trim());
  });

  if ($('#appIconPickBtn') && $('#appIconFile')) {
    $('#appIconPickBtn').addEventListener('click', (e) => {
      e.preventDefault();
      $('#appIconFile').click();
    });
    $('#appIconFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
        setIconStatus('Only PNG, JPG, WebP, or GIF allowed.', 'err');
        showToast('Please choose a PNG, JPG, WebP, or GIF image.', true);
        e.target.value = '';
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        setIconStatus('File too large (max 8 MB raw).', 'err');
        showToast('Image file is too large (max 8 MB).', true);
        e.target.value = '';
        return;
      }
      const pickBtn = $('#appIconPickBtn');
      try {
        setIconStatus('Uploading icon...', '');
        const dataUrl = file.type === 'image/gif' && file.size <= 1.8 * 1024 * 1024
          ? await new Promise((res, rej) => {
              const r = new FileReader();
              r.onload = () => res(r.result);
              r.onerror = () => rej(new Error('Could not read GIF file.'));
              r.readAsDataURL(file);
            })
          : await compressIconFile(file, 256);

        // Instant local preview while uploading
        $('#appIconPreview').src = dataUrl;
        const result = await withButtonLoading(pickBtn, 'Uploading...', () =>
          api('/api/admin/upload-icon', {
            method: 'POST',
            body: JSON.stringify({ data_url: dataUrl, filename: file.name }),
            loadingText: 'Uploading app icon...',
          })
        );
        $('#appIconUrl').value = result.url;
        $('#appIconPreview').src = result.url;
        setIconStatus(`Uploaded: ${file.name}`, 'ok');
        showToast('App icon uploaded! Click Save Application to apply.');
      } catch (err) {
        setIconStatus(err.message || 'Upload failed.', 'err');
        showToast(err.message || 'Failed to upload icon.', true);
      } finally {
        e.target.value = '';
      }
    });
  }

  if ($('#appIconResetBtn')) {
    $('#appIconResetBtn').addEventListener('click', (e) => {
      e.preventDefault();
      $('#appIconUrl').value = 'assets/images/logo.jpeg';
      $('#appIconPreview').src = resolveIconPreview('assets/images/logo.jpeg');
      setIconStatus('Reset to default logo.', '');
    });
  }

  $('#appForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#appId').value;
    const payload = {
      name: $('#appName').value.trim().toUpperCase(),
      slug: $('#appSlug').value.trim(),
      referral_url: $('#appRefUrl').value.trim(),
      icon_url: $('#appIconUrl').value.trim() || 'assets/images/logo.jpeg',
      rank_order: parseInt($('#appRank').value, 10) || 1,
      category: $('#appCategory').value,
      bonus_amount: parseInt($('#appBonusAmt').value, 10) || 0,
      bonus_text: $('#appBonusText').value.trim(),
      min_withdrawal_amount: parseInt($('#appWdAmt').value, 10) || 100,
      min_withdrawal: $('#appWdText').value.trim(),
      players_count: $('#appPlayers').value.trim(),
      rating: parseFloat($('#appRating').value) || 4.5,
      detail_page_slug: $('#appDetailSlug').value.trim(),
      description: $('#appDesc').value.trim(),
      is_active: $('#appActive').checked,
      is_new: $('#appNew').checked,
      is_diwa: $('#appDiwa').checked,
      is_slider: $('#appSlider').checked,
      is_top_rated: $('#appTopRated').checked,
      is_popup: $('#appPopup').checked,
    };
    const submitBtn = e.target.querySelector('button[type="submit"]');
    try {
      await withButtonLoading(submitBtn, id ? 'Updating...' : 'Saving...', async () => {
        if (id) {
          await api(`/api/admin/apps/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
            loadingText: `Updating ${payload.name}...`,
          });
          showToast('Application updated successfully!');
        } else {
          await api('/api/admin/apps', {
            method: 'POST',
            body: JSON.stringify(payload),
            loadingText: `Adding ${payload.name}...`,
          });
          showToast('New application added!');
        }
      });
      closeAppModal();
      loadAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // ===== SETTINGS & NOTICES FORMS =====
  function populateSettingsForms() {
    ['#settingsForm', '#seoForm', '#noticesForm', '#guideHeaderForm'].forEach((sel) => {
      const form = $(sel);
      if (!form) return;
      Array.from(form.elements).forEach((el) => {
        if (el.name && state.settings[el.name] !== undefined) {
          el.value = state.settings[el.name];
        }
      });
    });
  }

  async function saveFormSettings(formEl, successMsg, triggerBtn = null) {
    const payload = {};
    Array.from(formEl.elements).forEach((el) => {
      if (el.name) payload[el.name] = el.value;
    });
    const btn = triggerBtn || formEl.querySelector('button[type="submit"]');
    try {
      const res = await withButtonLoading(btn, 'Saving...', () =>
        api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(payload),
          loadingText: 'Saving settings to Supabase...',
        })
      );
      state.settings = res.settings || state.settings;
      showToast(successMsg);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  $('#settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    saveFormSettings(e.target, 'Site & branding settings saved!');
  });
  $('#seoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    saveFormSettings(e.target, 'SEO settings saved! SSR tags updated live.');
  });
  const regenBtn = $('#regenSeoFilesBtn');
  if (regenBtn) {
    regenBtn.addEventListener('click', async () => {
      if (!confirm('Regenerate sitemap.xml & llm.xml from database? (robots.txt will NOT be overwritten.)')) return;
      try {
        const res = await api('/api/admin/seo-files/regenerate', { method: 'POST' });
        showToast(res.message || 'SEO files regenerated!');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }
  $('#noticesForm').addEventListener('submit', (e) => {
    e.preventDefault();
    saveFormSettings(e.target, 'Notices & disclaimer saved!');
  });

  // ===== FEATURE & GUIDE TABS =====
  function renderTabEditors() {
    const makeCards = (tabs, prefix) => (tabs || []).map((t, i) => `
      <div class="tab-editor-card" data-tab-idx="${i}">
        <label class="field"><span>Tab #${i + 1} Button Label</span><input class="input-ctrl" data-field="tab_label" value="${esc(t.tab_label)}" /></label>
        <label class="field"><span>Heading</span><input class="input-ctrl" data-field="heading" value="${esc(t.heading)}" /></label>
        <label class="field"><span>Content</span><textarea class="input-ctrl" rows="3" data-field="body">${esc(t.body)}</textarea></label>
      </div>
    `).join('');
    $('#featureTabsEditor').innerHTML = makeCards(state.featureTabs, 'ft');
    $('#guideTabsEditor').innerHTML = makeCards(state.guideTabs, 'gt');
  }

  function readTabEditor(containerSel) {
    return $$(`${containerSel} .tab-editor-card`).map((card, i) => ({
      sort_order: i + 1,
      tab_label: card.querySelector('[data-field="tab_label"]').value.trim(),
      heading: card.querySelector('[data-field="heading"]').value.trim(),
      body: card.querySelector('[data-field="body"]').value.trim(),
    }));
  }

  $('#saveFeatureTabsBtn').addEventListener('click', async (e) => {
    try {
      await withButtonLoading(e.currentTarget, 'Saving...', () =>
        api('/api/admin/tabs/feature_tabs', {
          method: 'PUT',
          body: JSON.stringify({ tabs: readTabEditor('#featureTabsEditor') }),
          loadingText: 'Saving Feature Tabs...',
        })
      );
      showToast('Feature tabs updated!');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('#saveGuideTabsBtn').addEventListener('click', async (e) => {
    try {
      await withButtonLoading(e.currentTarget, 'Saving...', async () => {
        await saveFormSettings($('#guideHeaderForm'), 'Guide header saved!');
        await api('/api/admin/tabs/guide_tabs', {
          method: 'PUT',
          body: JSON.stringify({ tabs: readTabEditor('#guideTabsEditor') }),
          loadingText: 'Saving Player Guide...',
        });
      });
      showToast('Player guide tabs updated!');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // ===== FAQS =====
  function renderFaqs() {
    const wrap = $('#faqsList');
    if (!state.faqs.length) {
      wrap.innerHTML = '<p style="color:#94a3b8;">No FAQs added yet.</p>';
      return;
    }
    wrap.innerHTML = state.faqs.map((f) => `
      <div class="faq-admin-card">
        <div>
          <h4>#${esc(f.sort_order)} — ${esc(f.question)} ${f.is_active === false ? '<span class="pill red">Hidden</span>' : ''}</h4>
          <p>${esc(f.answer)}</p>
        </div>
        <div class="action-btns">
          <button class="icon-btn" data-edit-faq="${esc(f.id)}"><i class="fa-solid fa-pen"></i></button>
          <button class="icon-btn del" data-del-faq="${esc(f.id)}"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    `).join('');

    wrap.querySelectorAll('[data-edit-faq]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fq = state.faqs.find((x) => x.id === btn.dataset.editFaq);
        if (fq) openFaqModal(fq);
      });
    });
    wrap.querySelectorAll('[data-del-faq]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this FAQ?')) return;
        try {
          await api(`/api/admin/faqs/${encodeURIComponent(btn.dataset.delFaq)}`, { method: 'DELETE' });
          showToast('FAQ deleted.');
          loadAllData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  }

  const faqModal = $('#faqModal');
  function openFaqModal(fq = null) {
    $('#faqModalTitle').textContent = fq ? 'Edit FAQ' : 'Add FAQ';
    $('#faqId').value = fq ? fq.id : '';
    $('#faqOrder').value = fq ? fq.sort_order : (state.faqs.length + 1);
    $('#faqQuestion').value = fq ? fq.question : '';
    $('#faqAnswer').value = fq ? fq.answer : '';
    $('#faqActive').checked = fq ? fq.is_active !== false : true;
    faqModal.classList.remove('hidden');
  }
  function closeFaqModal() { faqModal.classList.add('hidden'); }
  $('#addFaqBtn').addEventListener('click', () => openFaqModal(null));
  $('#closeFaqModal').addEventListener('click', closeFaqModal);
  $('#cancelFaqModal').addEventListener('click', closeFaqModal);

  $('#faqForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#faqId').value;
    const payload = {
      sort_order: parseInt($('#faqOrder').value, 10) || 1,
      question: $('#faqQuestion').value.trim(),
      answer: $('#faqAnswer').value.trim(),
      is_active: $('#faqActive').checked,
    };
    const submitBtn = e.target.querySelector('button[type="submit"]');
    try {
      await withButtonLoading(submitBtn, id ? 'Updating...' : 'Saving...', async () => {
        if (id) {
          await api(`/api/admin/faqs/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
            loadingText: 'Updating FAQ...',
          });
          showToast('FAQ updated!');
        } else {
          await api('/api/admin/faqs', {
            method: 'POST',
            body: JSON.stringify(payload),
            loadingText: 'Adding FAQ...',
          });
          showToast('FAQ added!');
        }
      });
      closeFaqModal();
      loadAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // ===== CHANGE 4-DIGIT PIN & RESEED =====
  $('#changePinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/admin/change-pin', {
        method: 'POST',
        body: JSON.stringify({
          current_pin: String(fd.get('current_pin') || '').trim(),
          new_pin: String(fd.get('new_pin') || '').trim(),
          confirm_pin: String(fd.get('confirm_pin') || '').trim(),
        }),
      });
      e.target.reset();
      showToast(res.message || 'PIN updated!');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('#reseedBtn').addEventListener('click', async () => {
    if (!confirm('Reset apps, settings, tabs, and FAQs back to the default seed data?')) return;
    try {
      const res = await api('/api/admin/seed', { method: 'POST' });
      showToast(`Database re-seeded (${res.count} apps).`);
      loadAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // ===== INITIALIZE =====
  (async function init() {
    try {
      const sess = await fetch('/api/admin/session', { credentials: 'same-origin' }).then((r) => r.json());
      if (sess.authenticated) {
        unlockUI();
      } else {
        lockUI('');
      }
    } catch {
      lockUI('Unable to reach backend server.');
    }
  })();
})();
