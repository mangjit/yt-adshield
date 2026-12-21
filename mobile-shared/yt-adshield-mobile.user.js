// ==UserScript==
// @name         YT AdShield Mobile (iOS Safari & Mobile)
// @namespace    https://github.com/mangjit/yt-adshield
// @version      1.0.1
// @description  Block YouTube Mobile ads, skip sponsors, and keep background playback working in iPhone Safari.
// @match        *://m.youtube.com/*
// @match        *://www.youtube.com/*
// @match        *://music.youtube.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
/*
 * YT AdShield Mobile â€” Shared Ad-Blocking, Background Play, PiP & SponsorBlock Engine
 * Targets YouTube Mobile Web (m.youtube.com / MWEB) for Android WebView, iOS WKWebView,
 * iOS Safari Web Extension, and Safari Userscripts.
 */
(function () {
  'use strict';

  if (window.__ytAdShieldMobileInstalled) return;
  window.__ytAdShieldMobileInstalled = true;

  var STORAGE_KEY = 'yt_adshield_mobile_cfg_v1';
  var DEFAULT_CONFIG = {
    enabled: true,
    blockAds: true,
    backgroundPlay: true,
    sponsorBlock: true,
    hideShorts: false,
    autoSkipFallback: true
  };

  function loadConfig() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        var out = {};
        for (var k in DEFAULT_CONFIG) {
          out[k] = typeof parsed[k] === 'boolean' ? parsed[k] : DEFAULT_CONFIG[k];
        }
        return out;
      }
    } catch (e) {}
    return Object.assign({}, DEFAULT_CONFIG);
  }

  var config = loadConfig();
  var pipModeActive = false;
  var lastKnownPlaying = false;
  var lastUserPauseTs = 0;

  // Anti-adblock bait check
  try {
    Object.defineProperty(window, 'google_ad_status', {
      value: 1,
      writable: false,
      configurable: true
    });
  } catch (e) {
    window.google_ad_status = 1;
  }

  function notifyNative(category, count) {
    if (!count || count <= 0) return;
    try {
      if (window.YTAdShieldAndroid && typeof window.YTAdShieldAndroid.onAdBlocked === 'function') {
        window.YTAdShieldAndroid.onAdBlocked(String(category), Number(count));
      }
    } catch (e) {}
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ytAdShield) {
        window.webkit.messageHandlers.ytAdShield.postMessage({
          type: 'AD_BLOCKED',
          category: String(category),
          count: Number(count)
        });
      }
    } catch (e) {}
  }

  function notifyPlaybackState(isPlaying, title) {
    try {
      if (window.YTAdShieldAndroid && typeof window.YTAdShieldAndroid.onPlaybackStateChanged === 'function') {
        window.YTAdShieldAndroid.onPlaybackStateChanged(Boolean(isPlaying), String(title || 'YouTube'));
      }
    } catch (e) {}
  }

  // =========================================================================
  // 1. BACKGROUND AUDIO & PiP PLAYBACK GUARD
  // =========================================================================
  function installBackgroundPlayHook() {
    var origHiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    var origVisDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');

    try {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: function () {
          if (config.enabled && (config.backgroundPlay || pipModeActive)) return false;
          return origHiddenDesc && origHiddenDesc.get ? origHiddenDesc.get.call(document) : false;
        }
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: function () {
          if (config.enabled && (config.backgroundPlay || pipModeActive)) return 'visible';
          return origVisDesc && origVisDesc.get ? origVisDesc.get.call(document) : 'visible';
        }
      });
    } catch (e) {}

    var suppressEvent = function (e) {
      if (config.enabled && (config.backgroundPlay || pipModeActive)) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('visibilitychange', suppressEvent, true);
    document.addEventListener('visibilitychange', suppressEvent, true);
    document.addEventListener('webkitvisibilitychange', suppressEvent, true);
    window.addEventListener('pagehide', suppressEvent, true);
    window.addEventListener('blur', suppressEvent, true);

    // Track intentional user taps so we never override a manual pause
    var markUserInteraction = function () {
      lastUserPauseTs = Date.now();
    };
    window.addEventListener('touchstart', markUserInteraction, true);
    window.addEventListener('pointerdown', markUserInteraction, true);
    window.addEventListener('click', markUserInteraction, true);
  }
  installBackgroundPlayHook();

  function getActiveVideo() {
    return document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

  function ensurePlaying() {
    var video = getActiveVideo();
    if (!video) return;
    // Resume if it was playing and wasn't paused by a direct user tap within the last 1.2s
    if (video.paused && lastKnownPlaying && (Date.now() - lastUserPauseTs > 1200)) {
      try {
        var p = video.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }
  }

  function pollPlaybackState() {
    var video = getActiveVideo();
    var playingNow = Boolean(video && !video.paused && !video.ended && video.readyState >= 2);
    if (playingNow !== lastKnownPlaying) {
      lastKnownPlaying = playingNow;
      var title = (document.title || 'YouTube').replace(/\s*-\s*YouTube\s*$/i, '');
      notifyPlaybackState(playingNow, title);
    }
  }

  // =========================================================================
  // 2. PAYLOAD SANITIZER (MWEB ytInitialPlayerResponse, ytInitialData, Shorts)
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
    mobileBannerPromoRenderer: true,
    itemSectionRendererWithAd: true
  };

  function shouldStrip() {
    return config.enabled && config.blockAds;
  }

  function isAdItem(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (AD_RENDERER_KEYS[k]) return true;
      if (config.hideShorts && (k === 'reelShelfRenderer' || k === 'shortsLockupViewModel' || k === 'richShelfRenderer')) {
        if (k !== 'richShelfRenderer' || (obj[k] && obj[k].isShorts)) return true;
      }
      if (k === 'richItemRenderer' && obj[k] && obj[k].content) {
        var ck = Object.keys(obj[k].content);
        for (var c = 0; c < ck.length; c++) {
          if (AD_RENDERER_KEYS[ck[c]]) return true;
        }
      }
    }
    return false;
  }

  function pruneTree(node, depth, counter) {
    if (!node || typeof node !== 'object' || depth > 14) return;
    if (Array.isArray(node)) {
      for (var i = node.length - 1; i >= 0; i--) {
        if (isAdItem(node[i])) {
          node.splice(i, 1);
          counter.n++;
          continue;
        }
        pruneTree(node[i], depth + 1, counter);
      }
      return;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var key = keys[j];
      if (AD_RENDERER_KEYS[key]) {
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

  function sanitizePayload(obj) {
    if (!shouldStrip() || !obj || typeof obj !== 'object') return obj;
    var counter = { n: 0 };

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

    if (obj.playerResponse && typeof obj.playerResponse === 'object') {
      sanitizePayload(obj.playerResponse);
    }

    if (
      obj.contents ||
      obj.continuationContents ||
      obj.onResponseReceivedActions ||
      obj.onResponseReceivedEndpoints ||
      obj.entries ||
      obj.overlay ||
      obj.auxiliaryUi
    ) {
      pruneTree(obj, 0, counter);
    }

    if (counter.n > 0) {
      notifyNative('payload', counter.n);
    }
    return obj;
  }

  function trapGlobal(name) {
    var current = window[name];
    if (current && typeof current === 'object') current = sanitizePayload(current);
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: true,
        get: function () { return current; },
        set: function (v) { current = v && typeof v === 'object' ? sanitizePayload(v) : v; }
      });
    } catch (e) {}
  }

  trapGlobal('ytInitialPlayerResponse');
  trapGlobal('ytInitialData');
  trapGlobal('ytInitialReelWatchSequenceResponse');

  var origJSONParse = JSON.parse;
  JSON.parse = function () {
    var res = origJSONParse.apply(this, arguments);
    if (
      shouldStrip() &&
      res &&
      typeof res === 'object' &&
      !Array.isArray(res) &&
      (
        'adPlacements' in res ||
        'playerAds' in res ||
        'adSlots' in res ||
        'adBreakHeartbeatParams' in res ||
        'playerResponse' in res ||
        'contents' in res ||
        'continuationContents' in res
      )
    ) {
      try { sanitizePayload(res); } catch (e) {}
    }
    return res;
  };

  // =========================================================================
  // 3. NETWORK INTERCEPTION (fetch + XHR)
  // =========================================================================
  var BLOCKED_URL_RE = /youtubei\/v1\/player\/ad_break|googleads\.g\.doubleclick\.net|pubads\.g\.doubleclick\.net|pagead2\.googlesyndication\.com|adservice\.google\.com|\/pagead\/|\/api\/stats\/ads|\/ptracking|\/get_midroll_info/i;
  var ALLOW_BAIT_RE = /static\.doubleclick\.net\/instream\/ad_status\.js/i;
  var INNERTUBE_RE = /\/youtubei\/v1\/(player|next|browse|search|get_watch|reel\/reel_item_watch|reel\/reel_watch_sequence)\b/i;

  function shouldBlockUrl(url) {
    if (!shouldStrip() || !url) return false;
    if (ALLOW_BAIT_RE.test(url)) return false;
    return BLOCKED_URL_RE.test(url);
  }

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch;
    window.fetch = function (input) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (shouldBlockUrl(url)) {
        notifyNative('network', 1);
        return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return origFetch.apply(this, arguments).then(function (resp) {
        if (!shouldStrip() || !INNERTUBE_RE.test(url)) return resp;
        try {
          var ct = resp.headers.get('content-type') || '';
          if (ct.indexOf('application/json') === -1) return resp;
          return resp.clone().json().then(function (data) {
            sanitizePayload(data);
            var h = new Headers(resp.headers);
            h.delete('content-length');
            h.delete('content-encoding');
            return new Response(JSON.stringify(data), { status: resp.status, statusText: resp.statusText, headers: h });
          }).catch(function () { return resp; });
        } catch (e) { return resp; }
      });
    };
  }

  var origOpen = XMLHttpRequest.prototype.open;
  var origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) {
    this.__ytMobUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (shouldBlockUrl(this.__ytMobUrl)) {
      notifyNative('network', 1);
      try {
        Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
        Object.defineProperty(this, 'status', { value: 200, configurable: true });
        Object.defineProperty(this, 'responseText', { value: '{}', configurable: true });
      } catch (e) {}
      var self = this;
      setTimeout(function () {
        if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
        if (typeof self.onload === 'function') self.onload();
      }, 0);
      return;
    }
    return origSend.apply(this, arguments);
  };

  // =========================================================================
  // 4. MOBILE COSMETIC CSS + PiP VIDEO FULL-FIT CSS + FALLBACK AD SKIPPER
  // =========================================================================
  function syncCss() {
    var style = document.getElementById('yt-adshield-mobile-css');
    if (!style) {
      style = document.createElement('style');
      style.id = 'yt-adshield-mobile-css';
      (document.head || document.documentElement).appendChild(style);
    }

    var rules = [
      // Clean full-bleed video layout while Android/iOS PiP window is active
      'html.yt-adshield-pip-mode, html.yt-adshield-pip-mode body { overflow: hidden !important; background: #000 !important; }',
      'html.yt-adshield-pip-mode ytm-mobile-topbar-renderer, html.yt-adshield-pip-mode ytm-pivot-bar-renderer, html.yt-adshield-pip-mode .watch-below-the-player, html.yt-adshield-pip-mode .player-controls-overlay { display: none !important; }',
      'html.yt-adshield-pip-mode #player-container-id, html.yt-adshield-pip-mode #movie_player, html.yt-adshield-pip-mode video.html5-main-video {',
      '  position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: 100vw !important; max-height: 100vh !important; object-fit: contain !important; background: #000 !important; z-index: 2147483640 !important;',
      '}'
    ];

    if (config.enabled && config.blockAds) {
      rules.push(
        'ad-slot-renderer,',
        'ytm-ad-slot-renderer,',
        'ytm-promoted-sparkles-web-renderer,',
        'ytm-promoted-sparkles-text-search-renderer,',
        'ytm-promoted-video-renderer,',
        'ytm-companion-ad-renderer,',
        'ytm-companion-slot,',
        'ytm-banner-promo-renderer,',
        'ytm-statement-banner-renderer,',
        'ytm-mealbar-promo-renderer,',
        'ytm-item-section-renderer:has(ad-slot-renderer),',
        'ytm-item-section-renderer:has(ytm-promoted-sparkles-web-renderer),',
        '.ad-interrupting .video-ads,',
        '.ytp-ad-module,',
        '.ytp-ad-overlay-container,',
        '.ytp-ad-message-container,',
        'ytd-ad-slot-renderer,',
        '#masthead-ad,',
        '#player-ads { display: none !important; height: 0 !important; overflow: hidden !important; }'
      );
      if (config.hideShorts) {
        rules.push('ytm-reel-shelf-renderer, ytm-pivot-bar-item-renderer:has(.pivot-shorts) { display: none !important; }');
      }
    }
    style.textContent = rules.join('\n');
  }

  var inAd = false;
  var prevMuted = false;
  var prevRate = 1;
  var lastSkipTs = 0;

  function checkAdFallback() {
    if (!config.enabled || !config.autoSkipFallback) return;
    var player = document.querySelector('#movie_player, .html5-video-player');
    var video = getActiveVideo();
    if (!player || !video) return;

    var isAd = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
    if (isAd) {
      if (!inAd) {
        inAd = true;
        prevMuted = video.muted;
        prevRate = video.playbackRate > 0 && video.playbackRate <= 4 ? video.playbackRate : 1;
      }
      video.muted = true;
      if (isFinite(video.duration) && video.duration > 0) {
        try { video.currentTime = Math.max(0, video.duration - 0.1); } catch (e) {}
      }
      try { video.playbackRate = 16; } catch (e) {}

      var skip = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, button.ytp-ad-overlay-close-button');
      if (skip && typeof skip.click === 'function') skip.click();

      var now = Date.now();
      if (now - lastSkipTs > 2000) {
        lastSkipTs = now;
        notifyNative('skipped', 1);
      }
    } else if (inAd) {
      inAd = false;
      video.muted = prevMuted;
      try { video.playbackRate = prevRate || 1; } catch (e) {}
    }
  }

  var sbCache = {};
  var curVid = null;
  var lastSbKey = '';

  function checkSponsorBlock() {
    if (!config.enabled || !config.sponsorBlock) return;
    var m = (window.location.href || '').match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    var vid = m ? m[1] : null;
    if (!vid) return;
    if (vid !== curVid) {
      curVid = vid;
      lastSbKey = '';
      if (!sbCache[vid]) {
        sbCache[vid] = [];
        if (typeof window.fetch === 'function') {
          window.fetch('https://sponsor.ajay.app/api/skipSegments?videoID=' + encodeURIComponent(vid) + '&categories=["sponsor","selfpromo"]')
            .then(function (r) { return r.ok ? r.json() : []; })
            .then(function (segs) { if (Array.isArray(segs)) sbCache[vid] = segs; })
            .catch(function () {});
        }
      }
    }
    var segs = sbCache[vid];
    if (!segs || !segs.length) return;
    var video = getActiveVideo();
    if (!video || video.paused) return;
    var t = video.currentTime;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (s.segment && t >= s.segment[0] && t < s.segment[1] - 0.3) {
        var key = vid + ':' + s.UUID;
        if (lastSbKey !== key) {
          lastSbKey = key;
          video.currentTime = s.segment[1];
          notifyNative('sponsor', 1);
        }
        break;
      }
    }
  }

  // Expose live API for native Android/iOS shells
  window.__ytAdShieldMobile = {
    getConfig: function () { return Object.assign({}, config); },
    setConfig: function (next) {
      if (next && typeof next === 'object') {
        for (var k in DEFAULT_CONFIG) {
          if (typeof next[k] === 'boolean') config[k] = next[k];
        }
        try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch (e) {}
        syncCss();
      }
      return config;
    },
    setPipMode: function (active) {
      pipModeActive = Boolean(active);
      var root = document.documentElement;
      if (root && root.classList) {
        if (pipModeActive) root.classList.add('yt-adshield-pip-mode');
        else root.classList.remove('yt-adshield-pip-mode');
      }
      syncCss();
      if (pipModeActive) {
        ensurePlaying();
        setTimeout(ensurePlaying, 250);
        setTimeout(ensurePlaying, 700);
      }
    },
    ensurePlaying: function () {
      ensurePlaying();
      setTimeout(ensurePlaying, 250);
      setTimeout(ensurePlaying, 700);
    },
    togglePlayPause: function () {
      var video = getActiveVideo();
      if (!video) return;
      if (video.paused) {
        var p = video.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } else {
        lastUserPauseTs = Date.now();
        video.pause();
      }
    }
  };

  function boot() {
    syncCss();
    setInterval(checkAdFallback, 400);
    setInterval(checkSponsorBlock, 800);
    setInterval(pollPlaybackState, 600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
