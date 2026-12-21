/*
 * YT AdShield TV — Samsung Tizen Smart TV YouTube (TVHTML5 / kabuki) Ad Blocker
 * Engineered from live REA inspection of YouTube TV (TVHTML5 v7.20261220.19.00 & tv-player-es6.js).
 *
 * Compatible with:
 *   - TizenBrew module loader (recommended for Samsung Tizen TV 3.0–8.0+)
 *   - Standalone Tizen Web App + LAN Injection Proxy
 *
 * Remote Control Shortcuts:
 *   - Samsung Remote GREEN button (keyCode 404) or Ctrl+Shift+A : Open/Close Settings OSD
 *   - D-Pad Up / Down + Enter : Navigate & toggle options
 *   - Return / Back (keyCode 10009 / Escape / Backspace) : Close OSD
 */
(function () {
  'use strict';

  if (window.__ytTizenAdShieldInstalled) return;
  window.__ytTizenAdShieldInstalled = true;

  var STORAGE_KEY = 'yt_adshield_tv_config_v1';
  var DEFAULT_CONFIG = {
    enabled: true,
    blockAds: true,
    hideMasthead: true,
    hideShorts: false,
    autoSkipFallback: true,
    sponsorBlock: true,
    showToasts: true
  };

  function loadConfig() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        var merged = {};
        for (var k in DEFAULT_CONFIG) {
          merged[k] = typeof parsed[k] === 'boolean' ? parsed[k] : DEFAULT_CONFIG[k];
        }
        return merged;
      }
    } catch (e) {}
    return Object.assign({}, DEFAULT_CONFIG);
  }

  function saveConfig(cfg) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch (e) {}
  }

  var config = loadConfig();
  var stats = {
    payloadAds: 0,
    networkBlocked: 0,
    fallbackSkips: 0,
    sponsorSkips: 0
  };

  // Anti-adblock bait check neutralization
  try {
    Object.defineProperty(window, 'google_ad_status', {
      value: 1,
      writable: false,
      configurable: true
    });
  } catch (e) {
    window.google_ad_status = 1;
  }

  // Register Samsung Tizen TV color keys if running inside a Tizen Web App / TizenBrew shell
  function registerTizenKeys() {
    try {
      if (window.tizen && window.tizen.tvinputdevice) {
        var keys = ['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'];
        for (var i = 0; i < keys.length; i++) {
          try {
            window.tizen.tvinputdevice.registerKey(keys[i]);
          } catch (e) {}
        }
      }
    } catch (e) {}
  }
  registerTizenKeys();

  // =========================================================================
  // 1. PAYLOAD SANITIZER (confirmed live in tv-player-es6.js: adSlots, adPlacements,
  //    playerAds, adBreakHeartbeatParams, and TV shelf/masthead ad renderers)
  // =========================================================================
  var PLAYER_AD_KEYS = [
    'adPlacements',
    'playerAds',
    'adSlots',
    'adBreakHeartbeatParams',
    'adBreakParams',
    'adSafetyReason'
  ];

  var AD_RENDERER_KEYS = {
    adSlotRenderer: true,
    inFeedAdLayoutRenderer: true,
    promotedSparklesWebRenderer: true,
    promotedSparklesTextSearchRenderer: true,
    promotedVideoRenderer: true,
    compactPromotedVideoRenderer: true,
    actionCompanionAdRenderer: true,
    bannerPromoRenderer: true,
    statementBannerRenderer: true,
    mealbarPromoRenderer: true,
    brandVideoShelfRenderer: true,
    brandVideoSingletonRenderer: true,
    enforcementMessageViewModel: true,
    displayAdRenderer: true,
    carouselAdRenderer: true,
    linearAdSequenceRenderer: true,
    instreamVideoAdRenderer: true,
    playerLegacyDesktopWatchAdsRenderer: true
  };

  var MASTHEAD_KEYS = {
    tvMastheadRenderer: true,
    mastheadRenderer: true,
    videoMastheadAdV3Renderer: true,
    primetimePromoRenderer: true
  };

  function isAdShelfItem(item) {
    if (!item || typeof item !== 'object') return false;
    var keys = Object.keys(item);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (AD_RENDERER_KEYS[k]) return true;
      if (config.hideMasthead && MASTHEAD_KEYS[k]) return true;
      if (k === 'tileRenderer' && item[k]) {
        var tr = item[k];
        if (tr.isAd || (tr.style && String(tr.style).indexOf('AD') !== -1)) return true;
        if (tr.metadata && tr.metadata.tileMetadataRenderer && tr.metadata.tileMetadataRenderer.lines) {
          // Check for explicit AD badge style on TV tiles
          var badges = tr.header && tr.header.tileHeaderRenderer && tr.header.tileHeaderRenderer.thumbnailOverlays;
          if (Array.isArray(badges)) {
            for (var b = 0; b < badges.length; b++) {
              if (badges[b] && badges[b].thumbnailOverlayBadgeViewModel && JSON.stringify(badges[b]).indexOf('BADGE_STYLE_TYPE_AD') !== -1) {
                return true;
              }
            }
          }
        }
      }
      if (config.hideShorts && (k === 'reelShelfRenderer' || k === 'shortsLockupViewModel')) {
        return true;
      }
    }
    return false;
  }

  function pruneTree(node, depth, counter) {
    if (!node || typeof node !== 'object' || depth > 14) return;

    if (Array.isArray(node)) {
      for (var i = node.length - 1; i >= 0; i--) {
        var el = node[i];
        if (el && typeof el === 'object' && !Array.isArray(el) && isAdShelfItem(el)) {
          node.splice(i, 1);
          counter.n++;
          continue;
        }
        pruneTree(el, depth + 1, counter);
      }
      return;
    }

    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var key = keys[j];
      if (AD_RENDERER_KEYS[key] || (config.hideMasthead && MASTHEAD_KEYS[key])) {
        delete node[key];
        counter.n++;
        continue;
      }
      if (key === 'auxiliaryUi' && node[key] && node[key].messageRenderers && node[key].messageRenderers.enforcementMessageViewModel) {
        delete node[key].messageRenderers.enforcementMessageViewModel;
        counter.n++;
      }
      pruneTree(node[key], depth + 1, counter);
    }
  }

  function sanitizeTVPayload(obj) {
    if (!config.enabled || !config.blockAds || !obj || typeof obj !== 'object') return obj;
    var counter = { n: 0 };

    // Strip player ad arrays & heartbeat tokens
    for (var i = 0; i < PLAYER_AD_KEYS.length; i++) {
      var key = PLAYER_AD_KEYS[i];
      if (key in obj) {
        var val = obj[key];
        if (Array.isArray(val) && val.length > 0) {
          obj[key] = [];
          counter.n += val.length;
        } else if (val !== undefined && val !== null && !Array.isArray(val)) {
          delete obj[key];
          counter.n++;
        }
      }
    }

    // Check nested playerResponse wrapper if present
    if (obj.playerResponse && typeof obj.playerResponse === 'object') {
      sanitizeTVPayload(obj.playerResponse);
    }

    // Prune TV browse/next/search/shelf ad renderers
    if (
      obj.contents ||
      obj.continuationContents ||
      obj.onResponseReceivedActions ||
      obj.onResponseReceivedEndpoints ||
      obj.header ||
      obj.auxiliaryUi ||
      obj.overlay
    ) {
      pruneTree(obj, 0, counter);
    }

    if (counter.n > 0) {
      stats.payloadAds += counter.n;
    }
    return obj;
  }

  // =========================================================================
  // 2. JSON.parse HOOK (catches YouTube TV kabuki/TVHTML5 inline & XHR decoding)
  // =========================================================================
  var origJSONParse = JSON.parse;
  JSON.parse = function (text, reviver) {
    var result = origJSONParse.apply(this, arguments);
    if (
      config.enabled &&
      config.blockAds &&
      result &&
      typeof result === 'object' &&
      !Array.isArray(result) &&
      (
        'adPlacements' in result ||
        'playerAds' in result ||
        'adSlots' in result ||
        'adBreakHeartbeatParams' in result ||
        'playerResponse' in result ||
        'contents' in result ||
        'continuationContents' in result ||
        'onResponseReceivedActions' in result
      )
    ) {
      try {
        sanitizeTVPayload(result);
      } catch (e) {}
    }
    return result;
  };

  // =========================================================================
  // 3. NETWORK INTERCEPTION (fetch + XMLHttpRequest)
  // =========================================================================
  var BLOCKED_URL_RE = /youtubei\/v1\/player\/ad_break|googleads\.g\.doubleclick\.net|pubads\.g\.doubleclick\.net|pagead2\.googlesyndication\.com|adservice\.google\.com|\/pagead\/|\/api\/stats\/ads|\/ptracking|\/get_midroll_info/i;
  var ALLOW_BAIT_RE = /static\.doubleclick\.net\/instream\/ad_status\.js/i;
  var INNERTUBE_API_RE = /\/youtubei\/v1\/(player|next|browse|search|get_watch|reel\/reel_item_watch)\b/i;

  function shouldBlockUrl(url) {
    if (!config.enabled || !config.blockAds || !url) return false;
    if (ALLOW_BAIT_RE.test(url)) return false;
    return BLOCKED_URL_RE.test(url);
  }

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (shouldBlockUrl(url)) {
        stats.networkBlocked++;
        return Promise.resolve(
          new Response('{}', {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          })
        );
      }

      return origFetch.apply(this, arguments).then(function (response) {
        if (!config.enabled || !config.blockAds || !INNERTUBE_API_RE.test(url)) {
          return response;
        }
        try {
          var ct = response.headers.get('content-type') || '';
          if (ct.indexOf('application/json') === -1) return response;
          return response.clone().json().then(function (data) {
            sanitizeTVPayload(data);
            var headers = new Headers(response.headers);
            headers.delete('content-length');
            headers.delete('content-encoding');
            return new Response(JSON.stringify(data), {
              status: response.status,
              statusText: response.statusText,
              headers: headers
            });
          }).catch(function () {
            return response;
          });
        } catch (e) {
          return response;
        }
      });
    };
  }

  var origXHROpen = XMLHttpRequest.prototype.open;
  var origXHRSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ytTvUrl = typeof url === 'string' ? url : String(url || '');
    return origXHROpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    var url = this.__ytTvUrl || '';
    if (shouldBlockUrl(url)) {
      stats.networkBlocked++;
      try {
        Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
        Object.defineProperty(this, 'status', { value: 200, configurable: true });
        Object.defineProperty(this, 'responseText', { value: '{}', configurable: true });
        Object.defineProperty(this, 'response', { value: '{}', configurable: true });
      } catch (e) {}
      var self = this;
      setTimeout(function () {
        try {
          if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
          if (typeof self.onload === 'function') self.onload();
        } catch (e) {}
      }, 0);
      return;
    }
    return origXHRSend.apply(this, arguments);
  };

  // =========================================================================
  // 4. TV COSMETIC CSS + FALLBACK AD SKIPPER
  // =========================================================================
  var TV_CSS = [
    '.ytp-ad-module,',
    '.ytp-ad-progress,',
    '.ytp-ad-underlay,',
    '.ytp-ad-overlay-container,',
    'ytlr-ad-slot-renderer,',
    'ytlr-masthead-renderer,',
    'yt-tv-ad-slot-renderer,',
    '[is-ad="true"] {',
    '  display: none !important;',
    '  visibility: hidden !important;',
    '}',
    '#yt-adshield-toast {',
    '  position: fixed;',
    '  right: 48px;',
    '  bottom: 48px;',
    '  z-index: 2147483646;',
    '  background: rgba(15, 17, 21, 0.92);',
    '  color: #f8fafc;',
    '  border: 2px solid #ef4444;',
    '  border-radius: 12px;',
    '  padding: 14px 22px;',
    '  font: 600 22px/1.3 Roboto, Arial, sans-serif;',
    '  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.55);',
    '  opacity: 0;',
    '  transition: opacity 0.25s ease;',
    '  pointer-events: none;',
    '}',
    '#yt-adshield-toast.visible { opacity: 1; }',
    '#yt-adshield-osd {',
    '  position: fixed;',
    '  inset: 0;',
    '  z-index: 2147483647;',
    '  background: rgba(0, 0, 0, 0.78);',
    '  display: none;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-family: Roboto, Arial, sans-serif;',
    '}',
    '#yt-adshield-osd.open { display: flex; }',
    '.yt-osd-panel {',
    '  width: 680px;',
    '  background: #141820;',
    '  border: 2px solid #2b3342;',
    '  border-radius: 18px;',
    '  padding: 32px;',
    '  color: #f1f5f9;',
    '  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);',
    '}',
    '.yt-osd-title { font-size: 32px; font-weight: 700; margin-bottom: 6px; }',
    '.yt-osd-sub { font-size: 18px; color: #94a3b8; margin-bottom: 20px; }',
    '.yt-osd-stats {',
    '  display: flex; gap: 14px; margin-bottom: 22px;',
    '}',
    '.yt-osd-stat {',
    '  flex: 1; background: #1c222d; border-radius: 12px; padding: 14px; text-align: center;',
    '}',
    '.yt-osd-stat b { display: block; font-size: 28px; color: #ef4444; }',
    '.yt-osd-stat span { font-size: 15px; color: #cbd5e1; }',
    '.yt-osd-item {',
    '  display: flex; justify-content: space-between; align-items: center;',
    '  padding: 16px 20px; margin-bottom: 10px; border-radius: 12px;',
    '  background: #1c222d; font-size: 22px; border: 3px solid transparent;',
    '}',
    '.yt-osd-item.focused { border-color: #ef4444; background: #262e3d; }',
    '.yt-osd-pill { padding: 4px 14px; border-radius: 999px; font-weight: 700; font-size: 18px; }',
    '.yt-osd-pill.on { background: #16a34a; color: #fff; }',
    '.yt-osd-pill.off { background: #475569; color: #e2e8f0; }',
    '.yt-osd-hint { margin-top: 16px; font-size: 17px; color: #94a3b8; text-align: center; }'
  ].join('\n');

  function injectStyle() {
    if (document.getElementById('yt-adshield-tv-style')) return;
    var style = document.createElement('style');
    style.id = 'yt-adshield-tv-style';
    style.textContent = TV_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  var toastTimer = null;
  function showToast(text) {
    if (!config.showToasts || !document.body) return;
    var el = document.getElementById('yt-adshield-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'yt-adshield-toast';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('visible');
    }, 2600);
  }

  var inAdState = false;
  var prevMuted = false;
  var prevRate = 1;
  var lastSkipTs = 0;

  function checkPlayerAdFallback() {
    if (!config.enabled || !config.autoSkipFallback) return;
    var player = document.querySelector('#movie_player, .html5-video-player');
    var video = document.querySelector('video');
    if (!player || !video) return;

    var isAd =
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting');

    if (isAd) {
      if (!inAdState) {
        inAdState = true;
        prevMuted = video.muted;
        prevRate = video.playbackRate > 0 && video.playbackRate <= 4 ? video.playbackRate : 1;
      }
      video.muted = true;
      if (isFinite(video.duration) && video.duration > 0) {
        try {
          video.currentTime = Math.max(0, video.duration - 0.1);
        } catch (e) {}
      }
      try {
        video.playbackRate = 16;
      } catch (e) {}

      var skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-container button');
      if (skipBtn && typeof skipBtn.click === 'function') {
        skipBtn.click();
      }

      var now = Date.now();
      if (now - lastSkipTs > 2000) {
        lastSkipTs = now;
        stats.fallbackSkips++;
        showToast('YT AdShield: Skipped Ad');
      }
    } else if (inAdState) {
      inAdState = false;
      video.muted = prevMuted;
      try {
        video.playbackRate = prevRate || 1;
      } catch (e) {}
    }
  }

  // =========================================================================
  // 5. OPTIONAL SPONSORBLOCK FOR YOUTUBE TV
  // =========================================================================
  var sbCache = {};
  var currentVideoId = null;
  var lastSponsorSkip = '';

  function extractVideoId() {
    var href = window.location.href || '';
    var m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
    var m2 = href.match(/#\/watch\?[^#]*v=([a-zA-Z0-9_-]{11})/);
    return m2 ? m2[1] : null;
  }

  function fetchSponsorSegments(videoId) {
    if (!videoId || sbCache[videoId]) return;
    sbCache[videoId] = [];
    var url = 'https://sponsor.ajay.app/api/skipSegments?videoID=' + encodeURIComponent(videoId) + '&categories=["sponsor","selfpromo","interaction"]';
    if (typeof window.fetch !== 'function') return;
    window.fetch(url).then(function (res) {
      if (!res.ok) return [];
      return res.json();
    }).then(function (segs) {
      if (Array.isArray(segs)) {
        sbCache[videoId] = segs;
      }
    }).catch(function () {});
  }

  function checkSponsorBlock() {
    if (!config.enabled || !config.sponsorBlock) return;
    var vid = extractVideoId();
    if (!vid) return;
    if (vid !== currentVideoId) {
      currentVideoId = vid;
      lastSponsorSkip = '';
      fetchSponsorSegments(vid);
    }
    var segs = sbCache[vid];
    if (!segs || !segs.length) return;
    var video = document.querySelector('video');
    if (!video || video.paused) return;
    var t = video.currentTime;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (!s.segment || s.segment.length < 2) continue;
      if (t >= s.segment[0] && t < s.segment[1] - 0.3) {
        var key = vid + ':' + s.UUID;
        if (lastSponsorSkip !== key) {
          lastSponsorSkip = key;
          video.currentTime = s.segment[1];
          stats.sponsorSkips++;
          showToast('YT AdShield: Skipped ' + (s.category || 'sponsor'));
        }
        break;
      }
    }
  }

  // =========================================================================
  // 6. SAMSUNG TV REMOTE SETTINGS OSD (Press GREEN button [404] or Ctrl+Shift+A)
  // =========================================================================
  var OSD_OPTIONS = [
    { key: 'enabled', label: 'Master Protection' },
    { key: 'blockAds', label: 'Block Video & Shelf Ads' },
    { key: 'hideMasthead', label: 'Hide Home Masthead Ads' },
    { key: 'autoSkipFallback', label: 'Auto-Skip Ad Fallback' },
    { key: 'sponsorBlock', label: 'SponsorBlock Auto-Skip' },
    { key: 'hideShorts', label: 'Hide Shorts Shelf' },
    { key: 'showToasts', label: 'Show On-Screen Notifications' }
  ];
  var osdOpen = false;
  var osdIndex = 0;

  function renderOSD() {
    var root = document.getElementById('yt-adshield-osd');
    if (!root && document.body) {
      root = document.createElement('div');
      root.id = 'yt-adshield-osd';
      document.body.appendChild(root);
    }
    if (!root) return;

    root.className = osdOpen ? 'open' : '';
    if (!osdOpen) return;

    var itemsHtml = '';
    for (var i = 0; i < OSD_OPTIONS.length; i++) {
      var opt = OSD_OPTIONS[i];
      var val = Boolean(config[opt.key]);
      itemsHtml +=
        '<div class="yt-osd-item' + (i === osdIndex ? ' focused' : '') + '">' +
        '<span>' + opt.label + '</span>' +
        '<span class="yt-osd-pill ' + (val ? 'on' : 'off') + '">' + (val ? 'ON' : 'OFF') + '</span>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="yt-osd-panel">' +
      '<div class="yt-osd-title">YT AdShield TV (REA)</div>' +
      '<div class="yt-osd-sub">Samsung Tizen YouTube TV Protection</div>' +
      '<div class="yt-osd-stats">' +
      '<div class="yt-osd-stat"><b>' + stats.payloadAds + '</b><span>Payload Ads</span></div>' +
      '<div class="yt-osd-stat"><b>' + stats.networkBlocked + '</b><span>Network Blocked</span></div>' +
      '<div class="yt-osd-stat"><b>' + stats.fallbackSkips + '</b><span>Ad Skips</span></div>' +
      '<div class="yt-osd-stat"><b>' + stats.sponsorSkips + '</b><span>Sponsors Skipped</span></div>' +
      '</div>' +
      itemsHtml +
      '<div class="yt-osd-hint">Up/Down: Navigate &bull; Enter: Toggle &bull; Back / GREEN: Close</div>' +
      '</div>';
  }

  window.addEventListener('keydown', function (e) {
    var isGreen = e.keyCode === 404 || e.key === 'ColorF1Green';
    var isShortcut = e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a');

    if (isGreen || isShortcut) {
      e.preventDefault();
      e.stopPropagation();
      osdOpen = !osdOpen;
      renderOSD();
      return;
    }

    if (!osdOpen) return;

    // Intercept remote navigation while OSD is open
    e.preventDefault();
    e.stopPropagation();

    if (e.keyCode === 38 || e.key === 'ArrowUp') {
      osdIndex = (osdIndex - 1 + OSD_OPTIONS.length) % OSD_OPTIONS.length;
      renderOSD();
    } else if (e.keyCode === 40 || e.key === 'ArrowDown') {
      osdIndex = (osdIndex + 1) % OSD_OPTIONS.length;
      renderOSD();
    } else if (e.keyCode === 13 || e.key === 'Enter') {
      var key = OSD_OPTIONS[osdIndex].key;
      config[key] = !config[key];
      saveConfig(config);
      renderOSD();
    } else if (e.keyCode === 10009 || e.keyCode === 27 || e.keyCode === 8 || e.key === 'Escape') {
      osdOpen = false;
      renderOSD();
    }
  }, true);

  function boot() {
    injectStyle();
    setInterval(checkPlayerAdFallback, 400);
    setInterval(checkSponsorBlock, 800);
    setTimeout(function () {
      showToast('YT AdShield TV Active (Press GREEN for Settings)');
    }, 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
