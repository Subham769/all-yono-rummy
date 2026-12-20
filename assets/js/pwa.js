/* =====================================================================
 * AL YONO RUMMY - PWA INSTALL & SERVICE WORKER CONTROLLER
 * Registers /sw.js and provides a clean "Install App" button + iOS guide.
 * Zero secrets, zero admin/API caching.
 * ===================================================================== */

(function () {
  'use strict';

  let deferredPrompt = null;
  let installBtn = null;
  let guideOverlay = null;

  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    document.referrer.startsWith('android-app://');

  const isIos = () =>
    /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  const isSecureContextForSw = () =>
    window.isSecureContext ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1';

  function injectStyles() {
    if (document.getElementById('pwa-install-styles')) return;
    const style = document.createElement('style');
    style.id = 'pwa-install-styles';
    style.textContent = `
      .pwa-install-fab {
        position: fixed;
        left: 12px;
        bottom: 14px;
        z-index: 90;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 10px 15px;
        border: 2px solid #ffcc00;
        border-radius: 999px;
        background: linear-gradient(135deg, #023824 0%, #059669 100%);
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        font-weight: 800;
        letter-spacing: 0.2px;
        box-shadow: 0 8px 22px rgba(2, 56, 36, 0.38);
        cursor: pointer;
        transition: transform 0.2s ease, box-shadow 0.2s ease;
      }
      .pwa-install-fab:hover {
        transform: translateY(-2px);
        box-shadow: 0 12px 26px rgba(2, 56, 36, 0.5);
      }
      .pwa-install-fab:active { transform: scale(0.97); }
      .pwa-install-fab.hidden { display: none !important; }
      .pwa-install-fab .pwa-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #ffcc00;
        box-shadow: 0 0 0 0 rgba(255, 204, 0, 0.6);
        animation: pwaPulse 2s infinite;
      }
      @keyframes pwaPulse {
        0% { box-shadow: 0 0 0 0 rgba(255, 204, 0, 0.65); }
        70% { box-shadow: 0 0 0 7px rgba(255, 204, 0, 0); }
        100% { box-shadow: 0 0 0 0 rgba(255, 204, 0, 0); }
      }
      .pwa-guide-overlay {
        position: fixed;
        inset: 0;
        z-index: 10000;
        background: rgba(2, 20, 14, 0.72);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .pwa-guide-overlay.hidden { display: none !important; }
      .pwa-guide-card {
        width: 100%;
        max-width: 340px;
        background: #ffffff;
        color: #0f172a;
        border-radius: 20px;
        padding: 22px 20px 18px;
        text-align: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
      }
      .pwa-guide-card img {
        width: 60px;
        height: 60px;
        border-radius: 14px;
        margin-bottom: 10px;
        border: 2px solid #10b981;
      }
      .pwa-guide-card h3 {
        margin: 0 0 8px;
        font-size: 18px;
        color: #023824;
      }
      .pwa-guide-card p {
        margin: 0 0 12px;
        font-size: 13.5px;
        line-height: 1.5;
        color: #475569;
      }
      .pwa-guide-steps {
        text-align: left;
        background: #f0fdf4;
        border: 1px solid #bbf7d0;
        border-radius: 12px;
        padding: 10px 14px;
        margin: 0 0 14px;
        font-size: 13px;
        color: #064e3b;
        line-height: 1.6;
      }
      .pwa-guide-close {
        width: 100%;
        padding: 11px 16px;
        border: none;
        border-radius: 12px;
        background: #045235;
        color: #ffffff;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
      }
      .pwa-toast {
        position: fixed;
        left: 50%;
        bottom: 72px;
        transform: translateX(-50%);
        z-index: 10001;
        background: #023824;
        color: #ffffff;
        border: 1px solid #ffcc00;
        padding: 10px 16px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 700;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
        white-space: nowrap;
      }
      @media (max-width: 600px) {
        .pwa-install-fab {
          left: 10px;
          bottom: 14px;
          padding: 9px 13px;
          font-size: 12px;
          gap: 6px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function showToast(msg) {
    const old = document.querySelector('.pwa-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'pwa-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function ensureGuideModal() {
    if (guideOverlay) return guideOverlay;
    guideOverlay = document.createElement('div');
    guideOverlay.className = 'pwa-guide-overlay hidden';
    guideOverlay.innerHTML = `
      <div class="pwa-guide-card" role="dialog" aria-modal="true" aria-label="Install Web App">
        <img src="/assets/images/pwa-icon-192.png" alt="AL YONO RUMMY" />
        <h3>Install AL YONO RUMMY App</h3>
        <p>Add this website to your home screen for fast, full-screen app access!</p>
        <div class="pwa-guide-steps" id="pwaGuideSteps"></div>
        <button type="button" class="pwa-guide-close" id="pwaGuideClose">Got It</button>
      </div>
    `;
    document.body.appendChild(guideOverlay);
    guideOverlay.addEventListener('click', (e) => {
      if (e.target === guideOverlay) guideOverlay.classList.add('hidden');
    });
    document.getElementById('pwaGuideClose').addEventListener('click', () => {
      guideOverlay.classList.add('hidden');
    });
    return guideOverlay;
  }

  function openGuide() {
    const ov = ensureGuideModal();
    const steps = document.getElementById('pwaGuideSteps');
    if (isIos()) {
      steps.innerHTML =
        '1. Safari me neeche <strong>Share (↑)</strong> icon tap karein.<br/>' +
        '2. <strong>Add to Home Screen</strong> select karein.<br/>' +
        '3. Top-right par <strong>Add</strong> tap karein.';
    } else {
      steps.innerHTML =
        '1. Browser ke top-right <strong>⋮ Menu</strong> par tap karein.<br/>' +
        '2. <strong>Install app</strong> ya <strong>Add to Home screen</strong> choose karein.<br/>' +
        '3. <strong>Install</strong> par tap karein.';
    }
    ov.classList.remove('hidden');
  }

  function createInstallButton() {
    if (isStandalone() || document.getElementById('pwaInstallBtn')) return;
    injectStyles();
    installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.id = 'pwaInstallBtn';
    installBtn.className = 'pwa-install-fab';
    installBtn.setAttribute('aria-label', 'Install Al Yono Rummy Web App');
    installBtn.innerHTML = '<span class="pwa-dot" aria-hidden="true"></span><i class="fa-solid fa-mobile-screen-button"></i><span>Install App</span>';
    installBtn.addEventListener('click', async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice.catch(() => null);
        deferredPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          installBtn.classList.add('hidden');
          showToast('Installing AL YONO RUMMY App...');
        }
      } else {
        openGuide();
      }
    });
    document.body.appendChild(installBtn);
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    createInstallButton();
    if (installBtn) installBtn.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.classList.add('hidden');
    showToast('AL YONO RUMMY App Installed!');
  });

  function registerSw() {
    if ('serviceWorker' in navigator && isSecureContextForSw()) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('[PWA] SW registration skipped:', err.message);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    // Don't show install button inside /admin
    if (location.pathname.startsWith('/admin')) return;
    registerSw();
    if (!isStandalone()) {
      createInstallButton();
    }
  });
})();
