import SwiftUI
import WebKit

struct YouTubeWebView: UIViewRepresentable {
    @ObservedObject var settings: AdShieldSettings

    func makeCoordinator() -> Coordinator {
        Coordinator(settings: settings)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let userContentController = WKUserContentController()
        userContentController.add(context.coordinator, name: "ytAdShield")

        if let scriptURL = Bundle.main.url(forResource: "mobile_adshield", withExtension: "js"),
           let scriptSource = try? String(contentsOf: scriptURL, encoding: .utf8) {
            let userScript = WKUserScript(
                source: scriptSource,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: false
            )
            userContentController.addUserScript(userScript)
        }

        config.userContentController = userContentController

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.06, green: 0.07, blue: 0.08, alpha: 1.0)
        webView.scrollView.backgroundColor = webView.backgroundColor
        context.coordinator.webView = webView

        // Compile and attach native WebKit network content blocker rules before loading YouTube
        if let rulesURL = Bundle.main.url(forResource: "webkit_content_rules", withExtension: "json"),
           let rulesJSON = try? String(contentsOf: rulesURL, encoding: .utf8) {
            WKContentRuleListStore.default().compileContentRuleList(
                forIdentifier: "YTAdShieldRulesV1",
                encodedContentRuleList: rulesJSON
            ) { ruleList, _ in
                DispatchQueue.main.async {
                    if let ruleList = ruleList {
                        context.coordinator.contentRuleList = ruleList
                        if self.settings.enabled {
                            webView.configuration.userContentController.add(ruleList)
                        }
                    }
                    if let url = URL(string: "https://m.youtube.com") {
                        webView.load(URLRequest(url: url))
                    }
                }
            }
        } else if let url = URL(string: "https://m.youtube.com") {
            webView.load(URLRequest(url: url))
        }

        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.syncConfig(to: webView)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        let settings: AdShieldSettings
        weak var webView: WKWebView?
        var contentRuleList: WKContentRuleList?

        init(settings: AdShieldSettings) {
            self.settings = settings
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "ytAdShield",
                  let body = message.body as? [String: Any],
                  let count = body["count"] as? Int, count > 0 else { return }
            DispatchQueue.main.async {
                self.settings.blockedCount += count
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            syncConfig(to: webView)
        }

        func syncConfig(to webView: WKWebView) {
            if let ruleList = contentRuleList {
                let ucc = webView.configuration.userContentController
                ucc.remove(ruleList)
                if settings.enabled {
                    ucc.add(ruleList)
                }
            }

            let payload: [String: Any] = [
                "enabled": settings.enabled,
                "blockAds": settings.enabled,
                "backgroundPlay": settings.backgroundPlay,
                "sponsorBlock": settings.sponsorBlock,
                "hideShorts": settings.hideShorts,
                "autoSkipFallback": settings.enabled
            ]
            if let data = try? JSONSerialization.data(withJSONObject: payload),
               let json = String(data: data, encoding: .utf8) {
                webView.evaluateJavaScript(
                    "window.__ytAdShieldMobile && window.__ytAdShieldMobile.setConfig(\(json));",
                    completionHandler: nil
                )
            }
        }
    }
}
