package com.ytadshield.android

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.materialswitch.MaterialSwitch
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : AppCompatActivity() {

    companion object {
        const val ACTION_PIP_PLAY_PAUSE = "com.ytadshield.android.ACTION_PIP_PLAY_PAUSE"
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: BackgroundWebView
    private lateinit var settingsButton: ImageButton
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var adShieldScript: String

    private var lastSystemInsets: Insets = Insets.NONE
    @Volatile private var isMediaPlaying: Boolean = false
    @Volatile private var currentVideoTitle: String = "YouTube"
    @Volatile private var isActivityForeground: Boolean = false

    private val blockedCount = AtomicInteger(0)
    private val prefs by lazy { getSharedPreferences("yt_adshield_prefs", Context.MODE_PRIVATE) }

    private var enabled: Boolean
        get() = prefs.getBoolean("enabled", true)
        set(v) = prefs.edit().putBoolean("enabled", v).apply()

    private var backgroundPlay: Boolean
        get() = prefs.getBoolean("backgroundPlay", true)
        set(v) = prefs.edit().putBoolean("backgroundPlay", v).apply()

    private var sponsorBlock: Boolean
        get() = prefs.getBoolean("sponsorBlock", true)
        set(v) = prefs.edit().putBoolean("sponsorBlock", v).apply()

    private var hideShorts: Boolean
        get() = prefs.getBoolean("hideShorts", false)
        set(v) = prefs.edit().putBoolean("hideShorts", v).apply()

    private val mediaActionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == ACTION_PIP_PLAY_PAUSE) {
                webView.evaluateJavascript(
                    "window.__ytAdShieldMobile && window.__ytAdShieldMobile.togglePlayPause();",
                    null
                )
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Ensure clean status bar & camera cutout handling across Android 10–16 (e.g. Pixel 10 Pro XL)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor("#0F1115")
        window.navigationBarColor = Color.parseColor("#0F1115")
        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        adShieldScript = assets.open("mobile_adshield.js").bufferedReader().use { it.readText() }

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0F1115"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = BackgroundWebView(this).apply {
            allowBackgroundPlayback = backgroundPlay
            setBackgroundColor(Color.parseColor("#0F1115"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        configureWebView()
        rootContainer.addView(webView)
        addShieldFloatingButton()
        setContentView(rootContainer)

        // Automatically resize WebView safely below status bar, front camera punch-hole cutout & gesture nav bar
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { _, windowInsets ->
            val safeInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            lastSystemInsets = safeInsets
            applySafeAreaPadding()
            windowInsets
        }
        ViewCompat.requestApplyInsets(rootContainer)

        ContextCompat.registerReceiver(
            this,
            mediaActionReceiver,
            IntentFilter(ACTION_PIP_PLAY_PAUSE),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    customView != null -> exitFullscreen()
                    webView.canGoBack() -> webView.goBack()
                    else -> finish()
                }
            }
        })

        val initialUrl = resolveIntentUrl(intent) ?: "https://m.youtube.com"
        webView.loadUrl(initialUrl)
    }

    private fun applySafeAreaPadding() {
        val inFullscreenOrPip = customView != null ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode)
        if (inFullscreenOrPip) {
            rootContainer.setPadding(0, 0, 0, 0)
        } else {
            rootContainer.setPadding(
                lastSystemInsets.left,
                lastSystemInsets.top,
                lastSystemInsets.right,
                lastSystemInsets.bottom
            )
        }
    }

    private fun setSystemBarsVisible(visible: Boolean) {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        if (visible) {
            controller.show(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        resolveIntentUrl(intent)?.let { webView.loadUrl(it) }
    }

    private fun resolveIntentUrl(intent: Intent?): String? {
        val data: Uri = intent?.data ?: return null
        return data.toString().replace("://www.youtube.com", "://m.youtube.com")
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.setSupportMultipleWindows(false)

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(AdShieldBridge(), "YTAdShieldAndroid")

        // Inject at document_start before YouTube inline scripts execute
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(
                webView,
                adShieldScript,
                setOf("https://m.youtube.com", "https://www.youtube.com", "https://music.youtube.com")
            )
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                if (enabled && AdBlockRules.shouldBlock(request?.url)) {
                    blockedCount.incrementAndGet()
                    return AdBlockRules.emptyBlockedResponse(request?.url)
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.evaluateJavascript(adShieldScript, null)
                pushConfigToPage()
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                settingsButton.visibility = View.GONE
                setSystemBarsVisible(false)
                applySafeAreaPadding()
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                rootContainer.addView(
                    view,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                    )
                )
            }

            override fun onHideCustomView() {
                exitFullscreen()
            }
        }
    }

    private fun exitFullscreen() {
        customView?.let { rootContainer.removeView(it) }
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        settingsButton.visibility = View.VISIBLE
        setSystemBarsVisible(true)
        applySafeAreaPadding()
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }

    private fun addShieldFloatingButton() {
        val dp = resources.displayMetrics.density
        settingsButton = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_menu_manage)
            setColorFilter(Color.WHITE)
            setBackgroundColor(Color.argb(195, 220, 38, 38))
            contentDescription = "YT AdShield Settings"
            setPadding((10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt())
            setOnClickListener { showSettingsSheet() }
        }
        val params = FrameLayout.LayoutParams((44 * dp).toInt(), (44 * dp).toInt()).apply {
            gravity = Gravity.BOTTOM or Gravity.END
            setMargins(0, 0, (14 * dp).toInt(), (72 * dp).toInt())
        }
        rootContainer.addView(settingsButton, params)
    }

    private fun buildPipParams(): PictureInPictureParams {
        val builder = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(16, 9))

        val toggleIntent = Intent(ACTION_PIP_PLAY_PAUSE).apply { setPackage(packageName) }
        val pending = PendingIntent.getBroadcast(
            this,
            2,
            toggleIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val iconRes = if (isMediaPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
        val actionTitle = if (isMediaPlaying) "Pause" else "Play"
        builder.setActions(
            listOf(
                RemoteAction(
                    Icon.createWithResource(this, iconRes),
                    actionTitle,
                    actionTitle,
                    pending
                )
            )
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val shouldAutoPip = isMediaPlaying && (webView.url?.contains("/watch") == true || customView != null)
            builder.setAutoEnterEnabled(shouldAutoPip)
            builder.setSeamlessResizeEnabled(true)
        }
        return builder.build()
    }

    private fun updatePipParams() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                setPictureInPictureParams(buildPipParams())
            } catch (_: Exception) {}
        }
    }

    private fun pushConfigToPage() {
        webView.allowBackgroundPlayback = backgroundPlay
        val json = JSONObject().apply {
            put("enabled", enabled)
            put("blockAds", enabled)
            put("backgroundPlay", backgroundPlay)
            put("sponsorBlock", sponsorBlock)
            put("hideShorts", hideShorts)
            put("autoSkipFallback", enabled)
        }.toString()
        webView.evaluateJavascript("window.__ytAdShieldMobile && window.__ytAdShieldMobile.setConfig($json);", null)
    }

    private fun showSettingsSheet() {
        val dp = resources.displayMetrics.density
        val dialog = BottomSheetDialog(this)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#141820"))
            val p = (20 * dp).toInt()
            setPadding(p, p, p, p)
        }

        val title = TextView(this).apply {
            text = "YT AdShield Android  •  Blocked: ${blockedCount.get()}"
            textSize = 17f
            setTextColor(Color.WHITE)
            setPadding(0, 0, 0, (14 * dp).toInt())
        }
        layout.addView(title)

        fun addToggle(label: String, initial: Boolean, onChange: (Boolean) -> Unit) {
            val sw = MaterialSwitch(this).apply {
                text = label
                isChecked = initial
                setTextColor(Color.parseColor("#E2E8F0"))
                textSize = 15f
                setPadding(0, (6 * dp).toInt(), 0, (6 * dp).toInt())
                setOnCheckedChangeListener { _, checked ->
                    onChange(checked)
                    pushConfigToPage()
                    if (!backgroundPlay) MediaPlaybackService.stop(this@MainActivity)
                }
            }
            layout.addView(sw)
        }

        addToggle("Enable Ad Blocker", enabled) { enabled = it }
        addToggle("Background Audio & Video", backgroundPlay) { backgroundPlay = it }
        addToggle("SponsorBlock Auto-Skip", sponsorBlock) { sponsorBlock = it }
        addToggle("Hide Shorts Shelf", hideShorts) { hideShorts = it }

        dialog.setContentView(layout)
        dialog.show()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // Fallback manual PiP trigger for Android 8–11 (Android 12+ uses setAutoEnterEnabled)
        if (Build.VERSION.SDK_INT in Build.VERSION_CODES.O until Build.VERSION_CODES.S) {
            if (isMediaPlaying && (webView.url?.contains("/watch") == true || customView != null)) {
                try {
                    enterPictureInPictureMode(buildPipParams())
                } catch (_: Exception) {}
            }
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        settingsButton.visibility = if (isInPictureInPictureMode || customView != null) View.GONE else View.VISIBLE
        applySafeAreaPadding()

        val shouldResumeInPip = isInPictureInPictureMode && isMediaPlaying
        if (isInPictureInPictureMode) {
            webView.onResume()
            webView.resumeTimers()
        }
        // Switch YouTube video cleanly to full-frame PiP layout & guard against swipe-up auto-pause
        webView.evaluateJavascript(
            "window.__ytAdShieldMobile && window.__ytAdShieldMobile.setPipMode($isInPictureInPictureMode, $shouldResumeInPip);",
            null
        )
    }

    override fun onResume() {
        super.onResume()
        isActivityForeground = true
        webView.onResume()
        webView.resumeTimers()
        updatePipParams()
    }

    override fun onPause() {
        super.onPause()
        isActivityForeground = false
        val inPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
        if (backgroundPlay || inPip) {
            // Keep Blink timers and media pipeline running seamlessly
            webView.onResume()
            webView.resumeTimers()
            webView.evaluateJavascript(
                "window.__ytAdShieldMobile && window.__ytAdShieldMobile.ensurePlaying();",
                null
            )
        } else {
            webView.onPause()
        }
    }

    override fun onStop() {
        super.onStop()
        val inPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
        if (backgroundPlay || inPip) {
            webView.onResume()
            webView.resumeTimers()
            webView.evaluateJavascript(
                "window.__ytAdShieldMobile && window.__ytAdShieldMobile.ensurePlaying();",
                null
            )
        }
    }

    override fun onDestroy() {
        try { unregisterReceiver(mediaActionReceiver) } catch (_: Exception) {}
        MediaPlaybackService.stop(this)
        webView.destroy()
        super.onDestroy()
    }

    inner class AdShieldBridge {
        @JavascriptInterface
        fun onAdBlocked(category: String, count: Int) {
            if (count > 0) blockedCount.addAndGet(count)
        }

        @JavascriptInterface
        fun onPlaybackStateChanged(playing: Boolean, title: String) {
            isMediaPlaying = playing
            if (title.isNotBlank()) currentVideoTitle = title
            runOnUiThread {
                updatePipParams()
                if (playing && backgroundPlay) {
                    if (isActivityForeground) {
                        MediaPlaybackService.start(this@MainActivity, currentVideoTitle)
                    }
                } else if (!playing) {
                    MediaPlaybackService.stop(this@MainActivity)
                }
            }
        }
    }
}
