// YT AdShield - MAIN World Payload Interceptor
// Runs at document_start before YouTube inline scripts execute.
// Engineered from live REA capture of YouTube's ytInitialPlayerResponse,
// Innertube /youtubei/v1/* endpoints, and static.doubleclick.net/instream/ad_status.js.
(function () {
  'use strict';

  if (window.__ytAdShieldInstalled) return;
  window.__ytAdShieldInstalled = true;

  const config = {
    enabled: true,
    blockPayloads: true
  };

  // Anti-adblock bait neutralization: YouTube checks window.google_ad_status === 1
  // (normally set by https://static.doubleclick.net/instream/ad_status.js)
  try {
    Object.defineProperty(window, 'google_ad_status', {
      value: 1,
      writable: false,
      configurable: true
    });
  } catch {
    window.google_ad_status = 1;
  }

  function reportBlocked(category, count) {
    if (!count || count <= 0) return;
    try {
      window.postMessage(
        { source: 'yt-adshield-main', type: 'AD_BLOCKED', category, count },
        window.location.origin
      );
    } catch {
      // Ignore cross-origin postMessage edge cases
    }
  }

  // Listen for runtime config updates from ISOLATED world content script
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source === 'yt-adshield-isolated' && event.data.type === 'CONFIG') {
      if (typeof event.data.config?.enabled === 'boolean') {
        config.enabled = event.data.config.enabled;
      }
      if (typeof event.data.config?.blockPayloads === 'boolean') {
        config.blockPayloads = event.data.config.blockPayloads;
      }
    }
  });

  // Top-level player response ad fields confirmed via live REA capture
  const PLAYER_AD_KEYS = [
    'adPlacements',
    'playerAds',
    'adSlots',
    'adBreakHeartbeatParams',
    'adBreakParams',
    'adSafetyReason'
  ];

  // Renderer keys inside feed / watch-next / browse JSON that deliver ads or anti-adblock promos
  const AD_RENDERER_KEYS = new Set([
    'adSlotRenderer',
    'inFeedAdLayoutRenderer',
    'promotedSparklesWebRenderer',
    'promotedSparklesTextSearchRenderer',
    'promotedVideoRenderer',
    'actionCompanionAdRenderer',
    'compactPromotedVideoRenderer',
    'bannerPromoRenderer',
    'statementBannerRenderer',
    'brandVideoSingletonRenderer',
    'brandVideoShelfRenderer',
    'enforcementMessageViewModel',
    'mealbarPromoRenderer',
    'carouselAdRenderer',
    'displayAdRenderer',
    'linearAdSequenceRenderer',
    'instreamVideoAdRenderer',
    'playerLegacyDesktopWatchAdsRenderer'
  ]);

  function shouldStrip() {
    return config.enabled && config.blockPayloads;
  }

  function pruneAdRenderers(node, depth, stats) {
    if (!node || typeof node !== 'object' || depth > 14) return;

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        const item = node[i];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          let isAdItem = false;
          for (const k of Object.keys(item)) {
            if (AD_RENDERER_KEYS.has(k)) {
              isAdItem = true;
              break;
            }
            // Handle richItemRenderer wrapping an adSlotRenderer
            if (k === 'richItemRenderer' && item[k]?.content) {
              const contentKeys = Object.keys(item[k].content);
              if (contentKeys.some((ck) => AD_RENDERER_KEYS.has(ck))) {
                isAdItem = true;
                break;
              }
            }
          }
          if (isAdItem) {
            node.splice(i, 1);
            stats.removed++;
            continue;
          }
        }
        pruneAdRenderers(item, depth + 1, stats);
      }
      return;
    }

    for (const key of Object.keys(node)) {
      if (AD_RENDERER_KEYS.has(key)) {
        delete node[key];
        stats.removed++;
        continue;
      }
      // Strip anti-adblock playability enforcement modals if injected
      if (key === 'auxiliaryUi' && node[key]?.messageRenderers?.enforcementMessageViewModel) {
        delete node[key].messageRenderers.enforcementMessageViewModel;
        stats.removed++;
      }
      pruneAdRenderers(node[key], depth + 1, stats);
    }
  }

  function sanitizePayload(obj) {
    if (!shouldStrip() || !obj || typeof obj !== 'object') return obj;
    const stats = { removed: 0 };

    // Strip player ad slots directly (supports single object or array of watch responses)
    const targets = Array.isArray(obj) ? obj : [obj];
    for (const item of targets) {
      if (!item || typeof item !== 'object') continue;
      const pr = item.playerResponse || item;
      if (pr && typeof pr === 'object') {
        for (const key of PLAYER_AD_KEYS) {
          if (key in pr) {
            const val = pr[key];
            if (Array.isArray(val) && val.length > 0) {
              pr[key] = [];
              stats.removed += val.length;
            } else if (val !== undefined && val !== null && (!Array.isArray(val))) {
              delete pr[key];
              stats.removed++;
            }
          }
        }
        if (pr.auxiliaryUi?.messageRenderers?.enforcementMessageViewModel) {
          delete pr.auxiliaryUi.messageRenderers.enforcementMessageViewModel;
          stats.removed++;
        }
      }
    }

    // Strip feed / companion / promo renderers in ytInitialData & Innertube browse/next responses
    pruneAdRenderers(obj, 0, stats);

    if (stats.removed > 0) {
      reportBlocked('payload', stats.removed);
    }
    return obj;
  }

  // 1. Intercept window.ytInitialPlayerResponse & window.ytInitialData before inline scripts run
  function trapGlobal(propName) {
    let current = window[propName];
    if (current && typeof current === 'object') {
      current = sanitizePayload(current);
    }
    try {
      Object.defineProperty(window, propName, {
        configurable: true,
        enumerable: true,
        get() {
          return current;
        },
        set(val) {
          current = sanitizePayload(val);
        }
      });
    } catch {
      // Fallback if property is non-configurable
    }
  }

  trapGlobal('ytInitialPlayerResponse');
  trapGlobal('ytInitialData');

  // 2. Intercept window.fetch for YouTube Innertube API calls (SPA video/feed/shorts navigation)
  const INNERTUBE_RE = /\/youtubei\/v1\/(player|next|browse|search|get_watch|reel\/reel_item_watch)\b/;
  const AD_BREAK_RE = /\/youtubei\/v1\/player\/ad_break\b/;

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';

      if (shouldStrip() && AD_BREAK_RE.test(url)) {
        reportBlocked('payload', 1);
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const response = await origFetch.apply(this, arguments);

      if (!shouldStrip() || !INNERTUBE_RE.test(url)) {
        return response;
      }

      try {
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return response;

        const cloned = response.clone();
        const data = await cloned.json();
        sanitizePayload(data);

        const bodyText = JSON.stringify(data);
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');

        return new Response(bodyText, {
          status: response.status,
          statusText: response.statusText,
          headers
        });
      } catch {
        return response;
      }
    };
  }

  // 3. Intercept XMLHttpRequest for any legacy XHR calls to Innertube/ad_break
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ytAdShieldUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    const url = this.__ytAdShieldUrl || '';
    if (shouldStrip() && INNERTUBE_RE.test(url)) {
      this.addEventListener('readystatechange', function () {
        if (this.readyState === 4 && this.status === 200 && typeof this.responseText === 'string') {
          try {
            const parsed = JSON.parse(this.responseText);
            sanitizePayload(parsed);
            const cleanedText = JSON.stringify(parsed);
            Object.defineProperty(this, 'responseText', { value: cleanedText, configurable: true });
            Object.defineProperty(this, 'response', { value: cleanedText, configurable: true });
          } catch {
            // Non-JSON or streaming chunked response; leave untouched
          }
        }
      });
    }
    return origSend.apply(this, arguments);
  };
})();
