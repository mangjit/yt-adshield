# YT AdShield (Desktop + Samsung Tizen TV + Android + iPhone)

A lightweight, cross-platform YouTube ad-blocking suite engineered from live Reverse-Engineer-Anything (REA) network, script, and DOM analysis of YouTube Web (`WEB`), YouTube TV (`TVHTML5` / `kabuki`), and YouTube Mobile (`MWEB`).

## Supported Platforms

| Directory | Platform | Highlights |
| :--- | :--- | :--- |
| [`extension/`](extension/) | **Edge / Chrome / Brave** | Manifest V3 extension — 15 DNR rules, `MAIN`-world payload sanitizer, cosmetic CSS, fallback ad-skipper, dark-mode popup |
| [`tizen-tv/`](tizen-tv/) | **Samsung Tizen Smart TV (3.0–8.0+)** | TizenBrew module (`mangjit/yt-adshield`) + standalone `.wgt` app + LAN proxy + Samsung Remote GREEN-button Settings OSD + SponsorBlock |
| [`android/`](android/) | **Android (8.0+ / API 26+)** | Native Kotlin WebView app — `shouldInterceptRequest` ad blocking, `document_start` JS sanitizer, Picture-in-Picture, Background Audio, SponsorBlock |
| [`ios/`](ios/) | **iPhone & iPad (iOS 15.0+)** | Native SwiftUI + `WKWebView` app (`WKContentRuleList` + `WKUserScript` + Background Audio + PiP) **plus** Safari Userscript (`mobile-shared/yt-adshield-mobile.user.js`) |
| [`mobile-shared/`](mobile-shared/) | **Shared Mobile Core** | Shared `MWEB` ad-blocking engine, Apple WebKit content blocker rules, and zero-sideload iOS Safari Userscript |

---

## Quick Install by Platform

### 1. Desktop Browser (Edge / Chrome / Brave)
1. Download `yt-adshield-extension-v1.0.0.zip` from [Releases](https://github.com/mangjit/yt-adshield/releases) and unzip it (or use `extension/`).
2. Open `edge://extensions` or `chrome://extensions` → enable **Developer mode** → **Load unpacked**.

### 2. Samsung Tizen Smart TV
- **TizenBrew (Recommended):** Add **`mangjit/yt-adshield`** in TizenBrew Module Manager and press **GREEN** on your Samsung remote for settings.
- **Standalone `.wgt` + LAN Proxy:** Sign/install `YTAdShieldTV.wgt` in Developer Mode and run `node tizen-tv/proxy/server.js`.

### 3. Android
- Download the compiled **`YTAdShield-Android.apk`** from the [Actions](https://github.com/mangjit/yt-adshield/actions) tab or [Releases](https://github.com/mangjit/yt-adshield/releases) and install on Android 8.0+.
- Or open `android/` in Android Studio and run `gradle assembleDebug`.

### 4. iPhone / iPad (iOS)
- **Zero-Sideload (Safari Userscript):** Install the free **Userscripts** app from the App Store, enable it in **Settings → Safari → Extensions**, and add `mobile-shared/yt-adshield-mobile.user.js`.
- **Standalone iOS App (`.ipa`):** Download **`YTAdShield-iOS-unsigned.ipa`** from [Actions](https://github.com/mangjit/yt-adshield/actions) or [Releases](https://github.com/mangjit/yt-adshield/releases) and sideload via **AltStore**, **SideStore**, or **Sideloadly** (or build from `ios/` with `xcodegen generate` in Xcode).

## Automated Builds (GitHub Actions)
Every push to `android/`, `ios/`, or `mobile-shared/` runs [build-mobile.yml](.github/workflows/build-mobile.yml) to compile:
- `YTAdShield-Android.apk` (Ubuntu runner, Gradle 8.11 + JDK 17)
- `YTAdShield-iOS-unsigned.ipa` (macOS runner, XcodeGen + `xcodebuild`)

## License
MIT
