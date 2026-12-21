# YT AdShield (Browser Extension + Samsung Tizen TV)

A lightweight YouTube ad-blocking suite engineered from live Reverse-Engineer-Anything (REA) network, script, and DOM analysis of both YouTube Web (`WEB`) and YouTube TV (`TVHTML5` / `kabuki`).

## Repository Layout

| Directory | Platform | Description |
| :--- | :--- | :--- |
| [`extension/`](extension/) | **Edge / Chrome / Brave (Desktop)** | Manifest V3 browser extension (15 DNR rules + `MAIN`-world payload sanitizer + cosmetic CSS + fallback ad-skipper + popup UI) |
| [`tizen-tv/`](tizen-tv/) | **Samsung Tizen Smart TV (Tizen 3.0–8.0+)** | TizenBrew module (`userScript.js`) + standalone Tizen `.wgt` app + zero-dependency LAN injection proxy + Samsung Remote OSD + SponsorBlock |

---

## 1. Browser Extension (Microsoft Edge / Google Chrome)

### Install from Release
1. Download **`yt-adshield-extension-v1.0.0.zip`** from the [Releases](https://github.com/mangjit/yt-adshield/releases/latest) page and unzip it (or use the `extension/` folder directly).
2. Open `edge://extensions` (Edge) or `chrome://extensions` (Chrome).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder (or `extension/`).

### How It Works
- **Declarative Net Request (`extension/rules/adblock_rules.json`):** Blocks YouTube/DoubleClick/PageAd endpoints for `youtube.com` initiators only while allowing `static.doubleclick.net/instream/ad_status.js` (`window.google_ad_status = 1`) to avoid anti-adblock popups.
- **MAIN-World Interceptor (`extension/src/page_interceptor.js`):** Strips `adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`, `mealbarPromoRenderer`, and feed/companion ad slots from `ytInitialPlayerResponse`, `ytInitialData`, `fetch`, and `XHR`.
- **Cosmetic & Fallback Skipper (`extension/src/content.js`, `extension/src/cosmetic.css`):** Removes ad slots and mutes/fast-forwards/skips any server-side ad that slips through, restoring original mute & playback speed afterward.

---

## 2. Samsung Tizen Smart TV (`tizen-tv/`)

### Option A: TizenBrew Module (Recommended — No PC Needed)
1. Install **TizenBrew** on your Samsung Tizen Smart TV.
2. Open **TizenBrew Module Manager** and add **`mangjit/yt-adshield`**.
3. Launch **YT AdShield TV** from TizenBrew.
4. Press the **GREEN** button on your Samsung Remote (`keyCode 404`) anytime inside YouTube TV to open the 10-foot Settings OSD (Ad Blocker, Masthead Hiding, SponsorBlock, Shorts Hiding, Live Stats).

### Option B: Standalone Tizen `.wgt` App + LAN Proxy
1. Download **`YTAdShieldTV.wgt`** (or build from `tizen-tv/tizen-app/`) and sign/install it onto your TV in Developer Mode via Tizen Studio (`tizen package -t wgt -s <profile>`).
2. On a PC/NAS on the same network, run:
   ```bash
   node tizen-tv/proxy/server.js
   ```
3. Launch **YT AdShield TV** on your Samsung TV and connect to `http://<YOUR_PC_IP>:8899/tv`.

---

## Release Assets (`v1.0.0`)
- `yt-adshield-extension-v1.0.0.zip` — Ready-to-load Chromium Manifest V3 extension
- `YTAdShieldTV.wgt` — Samsung Tizen TV Web App package
- `userScript.js` — Standalone YouTube TV (`TVHTML5`) userscript
- `yt-adshield-tizen-tv-v1.0.0.zip` — Complete Samsung Tizen TV app + LAN proxy bundle

## License
MIT
