package io.github.szbaliint.harangszo

import android.net.Uri
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * The page's bridge: window.HarangszoApp, with one method, postMessage(text).
 *
 * WebViewCompat.addWebMessageListener rather than addJavascriptInterface: the object is injected ONLY into frames of
 * https://szbaliint.github.io (never into another site, nor into the map's Google frames), each message says its frame
 * and origin, and the listener runs on the UI thread, so the top page's address is checked on every message too.
 *
 * Messages (JSON text):
 *   {"type":"snapshot","snapshot":{…}}  the widgets' data (app.js widgetSnapshot()), stored if it parses
 *   {"type":"about"}                    the "Az alkalmazásról" entry of the site's footer: the native about dialog
 * The page knows the app's version from its own address (?app=android&v=<versionCode>).
 */
class WebBridge(private val activity: MainActivity) : WebViewCompat.WebMessageListener {
    private val io = Executors.newSingleThreadExecutor()

    override fun onPostMessage(view: WebView, message: WebMessageCompat, sourceOrigin: Uri, isMainFrame: Boolean, replyProxy: JavaScriptReplyProxy) {
        if (!isMainFrame || sourceOrigin.toString() != AppConfig.ORIGIN || !AppConfig.isOurPage(view.url)) return
        val text = message.data ?: return
        if (text.length > SnapshotParser.MAX_CHARS + 100) return
        val o = try { JSONObject(text) } catch (e: Exception) { return }
        when (o.optString("type")) {
            "snapshot" -> {
                val snap = o.optJSONObject("snapshot") ?: return
                val app = activity.applicationContext
                io.execute { if (SnapshotStore.save(app, snap.toString())) Widgets.refresh(app) }
            }
            "about" -> activity.showAbout()
        }
    }

    companion object {
        const val NAME = "HarangszoApp"

        /** Offers the bridge to our origin's main page; false when this WebView is too old to do it safely. */
        fun install(webView: WebView, bridge: WebBridge): Boolean {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
            WebViewCompat.addWebMessageListener(webView, NAME, setOf(AppConfig.ORIGIN), bridge)
            return true
        }
    }
}
