package com.ytadshield.android

import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream

object AdBlockRules {

    private val blockedHosts = setOf(
        "googleads.g.doubleclick.net",
        "pubads.g.doubleclick.net",
        "securepubads.g.doubleclick.net",
        "pagead2.googlesyndication.com",
        "tpc.googlesyndication.com",
        "adservice.google.com",
        "s0.2mdn.net"
    )

    private val blockedPathPrefixes = listOf(
        "/pagead/",
        "/api/stats/ads",
        "/ptracking",
        "/get_midroll_info",
        "/youtubei/v1/player/ad_break"
    )

    fun shouldBlock(uri: Uri?): Boolean {
        if (uri == null) return false
        val host = uri.host?.lowercase() ?: return false
        val path = uri.path?.lowercase() ?: ""

        // Allow YouTube's anti-adblock bait check
        if (host == "static.doubleclick.net" && path == "/instream/ad_status.js") {
            return false
        }

        if (host in blockedHosts) return true

        if (host.endsWith("youtube.com") || host.contains(".google.")) {
            if (blockedPathPrefixes.any { path.startsWith(it) }) return true
            if (path.startsWith("/api/stats/qoe") && (uri.query?.contains("adformat=") == true)) {
                return true
            }
        }
        return false
    }

    fun emptyBlockedResponse(uri: Uri?): WebResourceResponse {
        val isJson = uri?.path?.contains("/youtubei/") == true
        val mime = if (isJson) "application/json" else "text/plain"
        val body = if (isJson) "{}" else ""
        return WebResourceResponse(
            mime,
            "UTF-8",
            200,
            "OK",
            mapOf("Access-Control-Allow-Origin" to "*"),
            ByteArrayInputStream(body.toByteArray(Charsets.UTF_8))
        )
    }
}
