// YT AdShield - ISOLATED World Content Script
// Bridges config/stats with background service worker, cleans DOM ad nodes,
// and provides a safe player ad-skipper fallback for any server-side ads.
(function () {
  'use strict';

  const DEFAULT_CONFIG = {
    enabled: true,
    blockPayloads: true,
    hideCosmetic: true,
    autoSkipFallback: true
  };

  let config = Object.assign({}, DEFAULT_CONFIG);
  let wasMutedBeforeAd = null;
  let prevPlaybackRate = 1;
  let inAdState = false;
  let lastSkipReportTs = 0;

  const AD_DOM_SELECTORS = [
    'ytd-ad-slot-renderer',
    'ytd-in-feed-ad-layout-renderer',
    'ytd-banner-promo-renderer',
    'ytd-statement-banner-renderer',
    'ytd-action-companion-ad-renderer',
    'ytd-promoted-sparkles-web-renderer',
    'ytd-promoted-video-renderer',
    'ytd-display-ad-renderer',
    'ytd-player-legacy-desktop-watch-ads-renderer',
    'ytd-mealbar-promo-renderer',
    '#masthead-ad'
  ].join(', ');

  const SKIP_BUTTON_SELECTORS = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    'button.ytp-ad-overlay-close-button'
  ].join(', ');

  function applyCosmeticAttribute() {
    const root = document.documentElement;
    if (!root) return;
    const active = config.enabled && config.hideCosmetic;
    root.setAttribute('data-yt-adshield-cosmetic', active ? '1' : '0');
  }

  function pushConfigToMainWorld() {
    applyCosmeticAttribute();
    try {
      window.postMessage(
        { source: 'yt-adshield-isolated', type: 'CONFIG', config },
        window.location.origin
      );
    } catch {
      // Ignore if origin unavailable during early startup
    }
  }

  function notifyBlocked(category, count) {
    if (!config.enabled || !count) return;
    try {
      chrome.runtime.sendMessage({ type: 'AD_BLOCKED', category, count }).catch(() => {});
    } catch {
      // Extension context may be invalidated after reload
    }
  }

  // Receive block notifications from MAIN world interceptor
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source === 'yt-adshield-main' && event.data.type === 'AD_BLOCKED') {
      notifyBlocked(event.data.category || 'payload', event.data.count || 1);
    }
  });

  // Receive live config updates from popup/background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'CONFIG_UPDATED' && msg.config) {
      config = Object.assign({}, DEFAULT_CONFIG, msg.config);
      pushConfigToMainWorld();
    }
  });

  // Load persisted config immediately
  chrome.storage.local.get(['config'], (data) => {
    if (data && data.config) {
      config = Object.assign({}, DEFAULT_CONFIG, data.config);
    }
    pushConfigToMainWorld();
  });

  function removeAdNodes() {
    if (!config.enabled || !config.hideCosmetic) return;
    let removed = 0;
    const nodes = document.querySelectorAll(AD_DOM_SELECTORS);
    for (const node of nodes) {
      if (node.dataset.ytAdshieldRemoved === '1') continue;
      node.dataset.ytAdshieldRemoved = '1';
      // Remove outer rich-item wrapper if this ad slot is the sole item inside it
      const richItem = node.closest('ytd-rich-item-renderer');
      if (richItem && richItem.querySelector('ytd-ad-slot-renderer')) {
        richItem.remove();
      } else {
        node.remove();
      }
      removed++;
    }

    // Dismiss anti-adblock enforcement popup if YouTube attempts to show one
    const enforcement = document.querySelector('ytd-enforcement-message-view-model');
    if (enforcement) {
      const dialog = enforcement.closest('tp-yt-paper-dialog');
      if (dialog) dialog.remove();
      else enforcement.remove();
      const backdrop = document.querySelector('tp-yt-iron-overlay-backdrop');
      if (backdrop) backdrop.remove();
      const video = document.querySelector('video.html5-main-video');
      if (video && video.paused) {
        video.play().catch(() => {});
      }
      removed++;
    }

    if (removed > 0) {
      notifyBlocked('dom', removed);
    }
  }

  function handlePlayerAdFallback() {
    if (!config.enabled || !config.autoSkipFallback) return;

    const player = document.querySelector('#movie_player');
    const video = document.querySelector('video.html5-main-video');
    if (!player || !video) return;

    const adActive =
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting');

    if (adActive) {
      if (!inAdState) {
        inAdState = true;
        wasMutedBeforeAd = video.muted;
        prevPlaybackRate = video.playbackRate > 0 && video.playbackRate <= 4 ? video.playbackRate : 1;
      }

      // Mute and jump/accelerate past any ad stream that slipped through
      video.muted = true;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        try {
          video.currentTime = Math.max(0, video.duration - 0.1);
        } catch {
          // Ignore seek errors on unbuffered streams
        }
      }
      try {
        video.playbackRate = 16;
      } catch {
        // Ignore if playbackRate is clamped
      }

      // Click skip / close buttons if present
      const skipBtns = document.querySelectorAll(SKIP_BUTTON_SELECTORS);
      for (const btn of skipBtns) {
        if (btn instanceof HTMLElement && btn.offsetParent !== null) {
          btn.click();
        }
      }

      const now = Date.now();
      if (now - lastSkipReportTs > 2000) {
        lastSkipReportTs = now;
        notifyBlocked('skipped', 1);
      }
    } else if (inAdState) {
      // Restore user's mute & playback speed cleanly once ad finishes
      inAdState = false;
      if (wasMutedBeforeAd !== null) {
        video.muted = wasMutedBeforeAd;
        wasMutedBeforeAd = null;
      }
      try {
        video.playbackRate = prevPlaybackRate || 1;
      } catch {
        // Ignore
      }
    }
  }

  let scheduled = false;
  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      removeAdNodes();
      handlePlayerAdFallback();
    });
  }

  function startObservers() {
    applyCosmeticAttribute();
    removeAdNodes();
    handlePlayerAdFallback();

    const observer = new MutationObserver(scheduleScan);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });

    // Periodic safety check for player ad state transitions
    setInterval(handlePlayerAdFallback, 400);
    window.addEventListener('yt-navigate-finish', scheduleScan, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObservers, { once: true });
  } else {
    startObservers();
  }
})();
