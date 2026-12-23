/* =====================================================================
 * AL YONO RUMMY - DYNAMIC FRONTEND LOADER
 * Fetches ALL content strictly from backend API (/api/site & /api/apps).
 * ZERO secrets, ZERO Supabase keys, ZERO admin logic in frontend!
 * ===================================================================== */

(function () {
  'use strict';

  const state = {
    apps: [],
    settings: {},
    activeFilter: 'all',
    searchQuery: '',
  };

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
    if (!u) return 'assets/images/logo.jpeg';
    if (/^https?:\/\//i.test(u) || u.startsWith('/') || u.startsWith('assets/')) return u;
    return 'assets/images/logo.jpeg';
  }

  function safeLink(url) {
    const u = String(url || '').trim();
    if (/^https?:\/\//i.test(u) || u.startsWith('/')) return u;
    return '#';
  }

  function appDownloadHref(app) {
    // Always route through backend /go/:slug so referral click is tracked and redirects cleanly
    if (app.slug) return `/go/${encodeURIComponent(app.slug)}`;
    return safeLink(app.referral_url);
  }

  function appDetailHref(app) {
    const slug = app.detail_page_slug || app.slug;
    if (slug) return `${encodeURIComponent(slug)}/index.html`;
    return appDownloadHref(app);
  }

  function renderSettings(s) {
    if (!s) return;
    state.settings = s;
    if (s.site_title) document.title = s.site_title;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && s.meta_description) metaDesc.setAttribute('content', s.meta_description);

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.textContent = val;
    };
    const setImg = (id, val) => {
      const el = document.getElementById(id);
      if (el && val) el.src = safeImg(val);
    };
    const setHref = (id, val) => {
      const el = document.getElementById(id);
      if (el && val) el.href = safeLink(val);
    };

    setText('brandTitle', s.brand_name);
    setImg('headerLogo', s.logo_url);
    setImg('heroLogo', s.logo_url);
    setImg('heroGraphic', s.hero_graphic_url);
    setText('heroTitle', s.hero_title);
    const heroSub = document.getElementById('heroSubtitle');
    if (heroSub && s.hero_subtitle !== undefined) {
      heroSub.innerHTML = esc(s.hero_subtitle).replace(/\n/g, '<br />');
    }

    setHref('navTelegram', s.telegram_url);
    setHref('popTelegramBtn', s.telegram_url);
    setHref('communityBtn', s.telegram_url);
    setHref('footerTelegram', s.telegram_url);
    const floatTg = document.getElementById('floatingTelegramBtn');
    if (floatTg) {
      if (s.telegram_url) floatTg.href = safeLink(s.telegram_url);
      if (s.telegram_button_text) floatTg.textContent = s.telegram_button_text;
    }

    setText('seoIntroText', s.seo_intro);
    setText('seoGuideTitle', s.seo_guide_title);
    setText('seoGuideBody', s.seo_guide_body);
    setText('noticeTitle', s.important_notice_title);
    setText('noticeBody', s.important_notice_body);
    setText('alertTitle', s.alert_title);
    setText('alertBody', s.alert_body);
    setImg('promoBanner1', s.promo_banner_1_url);
    setImg('promoBanner2', s.promo_banner_2_url);

    setText('guideBadge', s.guide_badge);
    setText('guideTitle', s.guide_title);
    setText('guideSubtitle', s.guide_subtitle);
    setText('communityTitle', s.community_title);
    setText('communityDesc', s.community_desc);
    setText('communityBtn', s.community_btn_text);

    setText('statGames', s.stat_games);
    setText('statPlayers', s.stat_players);
    setText('statTournaments', s.stat_tournaments);

    setText('legalTitle', s.legal_disclaimer_title);
    setText('legalBody', s.legal_disclaimer_body);
    setText('ageBadge', s.age_badge);
    setText('sliderTitleText', s.slider_title);
    setText('sliderBadge', s.slider_badge);
    setText('footerCopyright', s.footer_copyright);
  }

  function renderApps() {
    const list = document.getElementById('all-apps-list');
    if (!list) return;

    let rows = [...state.apps];
    const q = state.searchQuery.toLowerCase().trim();
    if (q) {
      rows = rows.filter((a) =>
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.category || '').toLowerCase().includes(q) ||
        String(a.slug || '').toLowerCase().includes(q)
      );
    }

    if (state.activeFilter === 'high_bonus') {
      rows.sort((a, b) => (b.bonus_amount || 0) - (a.bonus_amount || 0));
    } else if (state.activeFilter === 'top_rated') {
      rows = rows.filter((a) => a.is_top_rated);
    } else if (state.activeFilter === 'new') {
      rows = rows.filter((a) => a.is_new);
    } else if (state.activeFilter === 'diwa') {
      rows = rows.filter((a) => a.is_diwa);
    } else {
      // Highest rank_order (newest app added at bottom in Admin) appears FIRST at TOP of main page!
      rows.sort((a, b) => (b.rank_order || 0) - (a.rank_order || 0));
    }

    const countEl = document.getElementById('appsCountPill');
    if (countEl) countEl.textContent = `${rows.length} Apps`;

    if (!rows.length) {
      list.innerHTML = '<div class="empty-state">No apps found matching your search.</div>';
      return;
    }

    list.innerHTML = rows.map((a, idx) => {
      const detHref = appDetailHref(a);
      const delay = Math.min(idx, 10) * 35;
      const playersLabel = `${String(a.players_count || '150.0K').replace(/\s*players$/i, '')} players`;
      const bonusLabel = a.bonus_amount ? `Signup Bonus ₹${a.bonus_amount}` : String(a.bonus_text || '').replace(/^🎁\s*/, '');
      return `
        <div class="app-list-row" style="animation-delay:${delay}ms" data-bonus="${esc(a.bonus_amount || 0)}" data-rank="${esc(a.rank_order || idx + 1)}">
          <div class="app-card-left">
            <div class="app-icon-col">
              <a href="${esc(detHref)}">
                <img src="${esc(safeImg(a.icon_url))}" alt="${esc(a.name)}" loading="lazy" decoding="async" width="68" height="68" />
              </a>
            </div>
            <div class="app-meta-col">
              <h2 class="app-title-heading"><a href="${esc(detHref)}">${esc(a.name)}</a></h2>
              <div class="app-players-row">
                <i class="fa-solid fa-user-group"></i>
                <span>${esc(playersLabel)}</span>
              </div>
              <div class="app-bonus-heading">
                <a href="${esc(detHref)}">
                  <i class="fa-solid fa-gift"></i>
                  <span>${esc(bonusLabel)}</span>
                </a>
              </div>
            </div>
          </div>
          <div class="app-action-col">
            <a class="app-download-btn" href="${esc(detHref)}">
              <span>Download</span>
              <i class="fa-solid fa-arrow-down"></i>
            </a>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderSlider() {
    const track = document.getElementById('sliderTrack');
    if (!track) return;
    const sliderApps = state.apps.filter((a) => a.is_slider);
    const items = (sliderApps.length ? sliderApps : state.apps.slice(0, 10));
    const renderSet = (arr) => arr.map((a) => `
      <a href="${esc(appDetailHref(a))}" class="app-card-item">
        <img src="${esc(safeImg(a.icon_url))}" alt="${esc(a.name)}" class="app-card-img" loading="lazy" />
        <span class="app-card-name">${esc(a.name)}</span>
      </a>
    `).join('');
    // Duplicate set for seamless infinite auto-scroll loop
    track.innerHTML = renderSet(items) + renderSet(items);
  }

  function wireTabClicks(btnWrap, contentWrap, btnAttr, panelAttr) {
    if (!btnWrap || !contentWrap) return;
    btnWrap.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.onclick = () => {
        const idx = btn.getAttribute(btnAttr);
        btnWrap.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        contentWrap.querySelectorAll('.tab-content').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = contentWrap.querySelector(`[${panelAttr}="${idx}"]`);
        if (panel) panel.classList.add('active');
      };
    });
  }

  function renderFeatureTabs(tabs) {
    const btnWrap = document.getElementById('featureTabButtons');
    const contentWrap = document.getElementById('featureTabContents');
    if (!btnWrap || !contentWrap || !tabs?.length) return;
    if (btnWrap.children.length > 0 && contentWrap.children.length > 0) {
      wireTabClicks(btnWrap, contentWrap, 'data-ft-idx', 'data-ft-panel');
      return;
    }
    btnWrap.innerHTML = tabs.map((t, i) => `
      <button type="button" class="tab-btn${i === 0 ? ' active' : ''}" data-ft-idx="${i}">${esc(t.tab_label)}</button>
    `).join('');
    contentWrap.innerHTML = tabs.map((t, i) => `
      <div class="tab-content${i === 0 ? ' active' : ''}" data-ft-panel="${i}">
        <strong>${esc(t.heading)}</strong> ${esc(t.body)}
      </div>
    `).join('');
    wireTabClicks(btnWrap, contentWrap, 'data-ft-idx', 'data-ft-panel');
  }

  function renderGuideTabs(tabs) {
    const btnWrap = document.getElementById('guideTabButtons');
    const contentWrap = document.getElementById('guideTabContents');
    if (!btnWrap || !contentWrap || !tabs?.length) return;
    if (btnWrap.children.length > 0 && contentWrap.children.length > 0) {
      wireTabClicks(btnWrap, contentWrap, 'data-gt-idx', 'data-gt-panel');
      return;
    }
    btnWrap.innerHTML = tabs.map((t, i) => `
      <button type="button" class="tab-btn${i === 0 ? ' active' : ''}" data-gt-idx="${i}">${esc(t.tab_label)}</button>
    `).join('');
    contentWrap.innerHTML = tabs.map((t, i) => `
      <div class="tab-content${i === 0 ? ' active' : ''}" data-gt-panel="${i}">
        <strong>${esc(t.heading)}</strong> ${esc(t.body)}
      </div>
    `).join('');
    wireTabClicks(btnWrap, contentWrap, 'data-gt-idx', 'data-gt-panel');
  }

  function renderFaqs(faqs) {
    const wrap = document.getElementById('faqList');
    if (!wrap || !faqs?.length) return;
    if (wrap.querySelectorAll('.faq-item').length === 0) {
      wrap.innerHTML = faqs.map((f, i) => `
        <div class="faq-item${i === 0 ? ' open' : ''}">
          <button type="button" class="faq-question">${esc(f.question)}</button>
          <div class="faq-answer">${esc(f.answer)}</div>
        </div>
      `).join('');
    }
    wrap.querySelectorAll('.faq-question').forEach((btn) => {
      btn.onclick = () => {
        const item = btn.closest('.faq-item');
        if (item) item.classList.toggle('open');
      };
    });
  }

  function initSliderScroll() {
    const slider = document.getElementById('customAppSlider');
    if (!slider) return;
    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;
    let isPaused = false;

    function step() {
      if (!isPaused && !isDown && slider.scrollWidth > slider.clientWidth) {
        slider.scrollLeft += 1;
        if (slider.scrollLeft >= slider.scrollWidth / 2) {
          slider.scrollLeft = 0;
        }
      }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);

    slider.addEventListener('mousedown', (e) => {
      isDown = true;
      startX = e.pageX - slider.offsetLeft;
      scrollLeft = slider.scrollLeft;
    });
    slider.addEventListener('mouseleave', () => { isDown = false; isPaused = false; });
    slider.addEventListener('mouseup', () => { isDown = false; isPaused = false; });
    slider.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - slider.offsetLeft;
      slider.scrollLeft = scrollLeft - (x - startX) * 1.5;
    });
    slider.addEventListener('mouseenter', () => { isPaused = true; });
    slider.addEventListener('touchstart', () => { isPaused = true; }, { passive: true });
    slider.addEventListener('touchend', () => { isPaused = false; }, { passive: true });
  }

  function initControls() {
    const searchInput = document.getElementById('liveAppSearch');
    const urlQ = new URLSearchParams(window.location.search).get('q');
    if (urlQ) {
      state.searchQuery = urlQ;
      if (searchInput) searchInput.value = urlQ;
    }
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.searchQuery = searchInput.value;
        renderApps();
      });
    }

    document.querySelectorAll('[data-filter-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.dataset.filterBtn;
        state.activeFilter = filter;
        document.querySelectorAll('[data-filter-btn]').forEach((b) => {
          b.classList.toggle('active', b.dataset.filterBtn === filter);
        });
        renderApps();
      });
    });
  }

  function initScrollReveal() {
    const targets = document.querySelectorAll('.seo-intro-box, .notice-alert-card, .promo-banner-wrap, .feature-tabs, .yono-container, .stats-counter-wrapper, .faq-section, .legal-disclaimer-box, .apps-slider-header');
    if (!('IntersectionObserver' in window)) return;
    targets.forEach((el) => el.classList.add('reveal-on-scroll'));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    targets.forEach((el) => io.observe(el));
  }

  function openPopularPopup(data) {
    const overlay = document.getElementById('popularPopupOverlay');
    if (!overlay || !data || !data.enabled || !data.app) return;
    const app = data.app;

    document.getElementById('popBadge').textContent = data.badge || '🔥 POPULAR PICK';
    document.getElementById('popAppIcon').src = safeImg(app.icon_url);
    document.getElementById('popAppIcon').alt = app.name || 'Popular App';
    document.getElementById('popAppName').textContent = app.name || 'Popular App';
    document.getElementById('popRating').textContent = String(app.rating || '4.8');
    document.getElementById('popPlayers').textContent = String(app.players_count || '250K+');
    document.getElementById('popBonus').textContent = app.bonus_text || '🎁 Sign Up Bonus ₹50';
    document.getElementById('popMinWd').textContent = app.min_withdrawal || 'Min Withdrawal ₹100';
    document.getElementById('popCtaText').textContent = data.cta_text || 'Download Now & Claim Bonus';
    const popSlug = app.detail_page_slug || app.slug;
    const popDetailUrl = popSlug ? `/${encodeURIComponent(popSlug)}/index.html` : appDownloadHref(app);
    const popDlBtn = document.getElementById('popDownloadBtn');
    popDlBtn.href = popDetailUrl;
    if (popSlug) {
      popDlBtn.removeAttribute('target');
      popDlBtn.removeAttribute('rel');
    } else {
      popDlBtn.setAttribute('target', '_blank');
      popDlBtn.setAttribute('rel', 'noopener noreferrer nofollow');
    }
    const popTg = document.getElementById('popTelegramBtn');
    if (popTg && state.settings && state.settings.telegram_url) {
      popTg.href = safeLink(state.settings.telegram_url);
    }

    const detailLink = document.getElementById('popDetailLink');
    if (popSlug) {
      detailLink.href = popDetailUrl;
      detailLink.classList.remove('hidden');
    } else {
      detailLink.classList.add('hidden');
    }

    const closePopup = () => overlay.classList.add('hidden');
    document.getElementById('popCloseBtn').onclick = closePopup;
    document.getElementById('popDismissBtn').onclick = closePopup;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closePopup();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePopup();
    });

    setTimeout(() => {
      overlay.classList.remove('hidden');
    }, 350);
  }

  async function boot() {
    initControls();
    initSliderScroll();
    initScrollReveal();
    try {
      const [siteRes, appsRes, popupRes] = await Promise.all([
        fetch('/api/site').then((r) => r.json()),
        fetch('/api/apps').then((r) => r.json()),
        fetch('/api/popup').then((r) => r.json()).catch(() => null),
      ]);
      renderSettings(siteRes.settings);
      renderFeatureTabs(siteRes.feature_tabs);
      renderGuideTabs(siteRes.guide_tabs);
      renderFaqs(siteRes.faqs);
      state.apps = appsRes.apps || [];
      // Skip wiping SSR cards on initial load only when server already rendered the matching banner-v2 layout
      const listEl = document.getElementById('all-apps-list');
      const hasSsrApps =
        Boolean(listEl && listEl.getAttribute('data-ssr-layout') === 'banner-v2') &&
        document.querySelectorAll('#all-apps-list .app-card-left').length > 0;
      if (!hasSsrApps || state.searchQuery || state.activeFilter !== 'all') {
        renderApps();
      }
      const hasSsrSlider = document.querySelectorAll('#sliderTrack .app-card-item').length > 0;
      if (!hasSsrSlider) {
        renderSlider();
      }
      if (popupRes) openPopularPopup(popupRes);
    } catch (err) {
      const list = document.getElementById('all-apps-list');
      if (list) {
        list.innerHTML = '<div class="empty-state">Unable to load apps from server. Make sure the backend is running (<code>npm start</code>).</div>';
      }
      console.error('Failed to hydrate site from backend:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
