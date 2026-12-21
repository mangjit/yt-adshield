# YT AdShield iOS (iPhone & iPad)

Two ways to get ad-free YouTube + Background Audio + SponsorBlock on iPhone/iPad:

## Option 1: Standalone iOS App (`YTAdShieldiOS` — SwiftUI + WKWebView)
- **Native WebKit Content Blocker (`webkit_content_rules.json`):** Zero-overhead network ad blocking via `WKContentRuleListStore`.
- **Document-Start Sanitizer (`mobile_adshield.js`):** Injected via `WKUserScript(.atDocumentStart)` to strip `adPlacements`, `playerAds`, `adSlots`, and feed/Shorts ads.
- **Background Audio & Picture-in-Picture:** Configured with `AVAudioSession(.playback)` and `UIBackgroundModes: audio` so playback continues when locking your iPhone.
- **Install:** Download `YTAdShield-iOS-unsigned.ipa` from GitHub Actions / Releases and sideload via **AltStore**, **SideStore**, or **Sideloadly** — or open in Xcode via `xcodegen generate`.

## Option 2: iPhone Safari (No Sideloading Needed!)
1. Install the free **Userscripts** app from the iOS App Store and enable it in **Settings → Safari → Extensions**.
2. Drop `mobile-shared/yt-adshield-mobile.user.js` into your Userscripts folder (Files app / iCloud Drive).
3. Open `m.youtube.com` in Safari — ads, Shorts (optional), and sponsors are blocked immediately with background playback support.
