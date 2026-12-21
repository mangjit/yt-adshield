# Keep WebView JS bridge methods intact
-keepclassmembers class com.ytadshield.android.MainActivity$AdShieldBridge {
    @android.webkit.JavascriptInterface <methods>;
}
