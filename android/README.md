# YT AdShield Android

Native Kotlin Android YouTube client wrapping `m.youtube.com` with 3-layer ad blocking, Picture-in-Picture, Background Audio, and SponsorBlock.

## Features
- **Network Blocking (`AdBlockRules.kt`):** Intercepts DoubleClick, PageAd, `/api/stats/ads`, `/ptracking`, `/get_midroll_info`, and `/youtubei/v1/player/ad_break` directly in `WebViewClient.shouldInterceptRequest` while allowing `ad_status.js`.
- **Document-Start Payload Sanitizer (`mobile_adshield.js`):** Injected via `WebViewCompat.addDocumentStartJavaScript` before YouTube scripts execute.
- **Picture-in-Picture & Background Audio:** Automatically enters PiP when leaving a playing video and keeps audio active when the screen locks.
- **Settings Sheet:** Tap the red floating shield button to toggle Ad Blocker, Background Audio, SponsorBlock, and Hide Shorts.

## Build & Install
- **Prebuilt APK:** Download `YTAdShield-Android.apk` from GitHub Actions / Releases and install on Android 8.0+ (API 26+).
- **Build locally:** Open `android/` in Android Studio or run:
  ```bash
  cd android
  gradle assembleDebug
  ```
