# YT AdShield (REA)

A lightweight **Manifest V3** YouTube ad blocker for Chromium-based browsers (Microsoft Edge, Google Chrome, Brave, Vivaldi), engineered directly from live Reverse-Engineer-Anything (REA) network & DOM capture of YouTube.

## Architecture (Based on Live REA Capture)

1. **Network Layer (`rules/adblock_rules.json` — Declarative Net Request)**
   - Blocks YouTube & Google ad endpoints observed in live traffic (`googleads.g.doubleclick.net`, `pagead2.googlesyndication.com`, `/pagead/lvz`, `youtube.com/pagead/*`, `/api/stats/ads`, `/ptracking`, `/get_midroll_info`, `/youtubei/v1/player/ad_break`), scoped strictly to `youtube.com` initiators so unrelated websites are untouched.
   - Explicitly **allows** `static.doubleclick.net/instream/ad_status.js` (priority 10) because live REA script inspection confirmed it sets `window.google_ad_status = 1;` as an anti-adblock bait check.

2. **MAIN-World Payload Sanitizer (`src/page_interceptor.js`, `run_at: "document_start"`)**
   - Traps `window.ytInitialPlayerResponse` and `window.ytInitialData` before YouTube's inline scripts execute, stripping `adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`, `adBreakParams`, `mealbarPromoRenderer`, `adSlotRenderer`, and `enforcementMessageViewModel`.
   - Wraps `window.fetch` and `XMLHttpRequest` for Innertube SPA endpoints (`/youtubei/v1/player`, `/next`, `/browse`, `/search`, `/reel/reel_item_watch`) and neutralizes `/youtubei/v1/player/ad_break`.
   - Reinforces `window.google_ad_status = 1`.

3. **ISOLATED-World Cosmetic & Fallback Skipper (`src/content.js` + `src/cosmetic.css`)**
   - Hides and removes feed, companion, banner, overlay, and promo ad containers (`ytd-ad-slot-renderer`, `ytd-in-feed-ad-layout-renderer`, `ytd-mealbar-promo-renderer`, `#masthead-ad`, `.ytp-ad-overlay-container`, etc.).
   - Provides a safe player fallback (`MutationObserver` on `#movie_player`): if an ad slips through (`.ad-showing` / `.ad-interrupting`), it mutes, fast-forwards/seeks to the end, clicks skip buttons, and restores your original mute state and playback speed immediately afterward.

4. **Popup UI & Service Worker (`popup/`, `src/background.js`)**
   - Master on/off switch (toggles DNR ruleset + content scripts live), per-layer toggles, and live per-tab & total block counters.

## How to Install (Microsoft Edge / Google Chrome)

1. Open `edge://extensions` (in Edge) or `chrome://extensions` (in Chrome).
2. Enable **Developer mode** (toggle in the left sidebar or top-right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Open or reload any YouTube tab — the toolbar badge and popup will track blocked ads in real time.
