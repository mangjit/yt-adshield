# YT AdShield TV (Samsung Tizen Smart TV)

An ad-free YouTube TV (`TVHTML5` / `kabuki`) module and Tizen Web App for **Samsung Tizen Smart TVs (Tizen 3.0–8.0+)**, engineered from live Reverse-Engineer-Anything (REA) inspection of YouTube TV (`TVHTML5 v7.20261220.19.00` & `tv-player-es6.js`).

## Live REA Findings That Shaped This App
- **User-Agent & Client-Hint Gating:** YouTube `/tv` redirects generic desktop browsers (`Sec-CH-UA` hints) to desktop YouTube; it serves the Leanback TV (`TVHTML5`) app specifically to Cobalt/Tizen Smart TV UAs without desktop client hints.
- **TV Player Ad Architecture (`tv-player-es6.js`):** Uses `adSlots` (14 refs), `adPlacements` (6 refs), `playerAds` (2 refs), `adBreakHeartbeatParams` (2 refs), `/youtubei/v1/player/ad_break` (18 refs), `pagead` (21 refs), and `doubleclick` (9 refs), plus player classes `.ad-showing`, `.ad-interrupting`, `.ytp-ad-module`, `.ytp-skip-ad-button`, `.ytp-ad-skip-button-container`.

## Features
- **3-Layer TV Ad Blocking (`src/userScript.js` → `dist/userScript.js`):**
  1. `JSON.parse` + `fetch` + `XMLHttpRequest` sanitizer stripping `adSlots`, `adPlacements`, `playerAds`, `adBreakHeartbeatParams`, TV masthead ads, and shelf `adSlotRenderer` tiles before `kabuki` renders them.
  2. Network-level blocking of `/youtubei/v1/player/ad_break`, `googleads.g.doubleclick.net`, `/pagead/`, `/api/stats/ads`, and `/ptracking` (while preserving `window.google_ad_status = 1`).
  3. Player fallback auto-skipper (mutes, jumps/accelerates `.ad-showing` / `.ad-interrupting`, clicks skip buttons, restores original mute & speed).
- **Optional SponsorBlock** (skips in-video sponsor/selfpromo segments on TV).
- **Samsung TV Remote Settings OSD:** Press the **GREEN** button on your Samsung Remote (`keyCode 404`, or `Ctrl+Shift+A` on keyboard) to open the 10-foot settings overlay and view live blocked stats.

---

## Option A: Install via TizenBrew (Recommended — No PC Needed After Install)

Samsung Tizen TVs do not have browser extensions, so **TizenBrew** injects modules directly into `https://www.youtube.com/tv` inside the TV's native web runtime (keeping 4K HDR, Google sign-in, and casting working).

1. Install **TizenBrew** on your Samsung TV (via Tizen Studio or TizenBrew Installer).
2. In **TizenBrew Module Manager**, add `mangjit/yt-adshield` (GitHub module).
3. Launch **YT AdShield TV** from TizenBrew.
4. Press the **GREEN** remote button anytime inside YouTube TV to open settings.

## Option B: Standalone Tizen `.wgt` App + LAN Proxy

1. On your PC (same Wi-Fi/LAN as your TV), start the zero-dependency injection proxy:
   ```powershell
   node proxy/server.js
   ```
2. Sign & install `dist/YTAdShieldTV.wgt` onto your Samsung TV in Developer Mode using Tizen Studio / `tizen-cli`:
   ```powershell
   tizen package -t wgt -s <your-samsung-cert-profile> -- tizen-app
   tizen install -n YTAdShieldTV.wgt -t <TV_IP>:26101
   ```
3. Open **YT AdShield TV** on the TV, enter `http://<YOUR_PC_IP>:8899/tv`, and press **Enter**.
