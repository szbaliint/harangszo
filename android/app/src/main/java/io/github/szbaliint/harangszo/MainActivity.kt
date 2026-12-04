package io.github.szbaliint.harangszo

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

/**
 * The public site (https://szbaliint.github.io/harangszo/) in a full-screen WebView: JavaScript and DOM storage on,
 * geolocation when the page asks for it (the site asks only from "Saját helyzetem"), every link that leaves the site
 * (Útvonal, Honlap, igenaptar, mailto, tel…) opened outside by the phone; the widgets open it at a church.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var topBar: View
    private lateinit var bottomBar: View
    private lateinit var offline: View
    private var pendingGeo: Pair<String, GeolocationPermissions.Callback>? = null
    private var mapReady = false
    private var mainFailed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildViews())
        configureWeb()
        web.loadUrl(AppConfig.startUrl(churchOf(intent)))
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        Updater.maybeCheck(this)
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    /** A widget was tapped while the app was open: show that church. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        churchOf(intent)?.let(::openChurch)
    }

    /* ---------- Views: the WebView between a navy band (status bar) and the page's own ground (navigation bar) ---------- */

    private fun buildViews(): View {
        val root = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.board)) }
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        topBar = View(this).apply { setBackgroundColor(getColor(R.color.board)) }
        web = WebView(this)
        bottomBar = View(this).apply { setBackgroundColor(getColor(R.color.page)) }
        column.addView(topBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
        column.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        column.addView(bottomBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
        root.addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        offline = buildOffline()
        root.addView(offline, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        // Android 11+: draw behind the system bars and paint them: the status bar navy, the navigation bar the page's
        // ground (the site's tab bar sits right above it). The keyboard pushes the page up. Older: the theme paints both navy.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            @Suppress("DEPRECATION")
            window.statusBarColor = Color.TRANSPARENT
            @Suppress("DEPRECATION")
            window.navigationBarColor = Color.TRANSPARENT
            window.isNavigationBarContrastEnforced = false
            root.setOnApplyWindowInsetsListener { _, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                val ime = insets.getInsets(WindowInsets.Type.ime())
                topBar.layoutParams.height = bars.top
                bottomBar.layoutParams.height = maxOf(bars.bottom, ime.bottom)
                column.setPadding(bars.left, 0, bars.right, 0)
                offline.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                column.requestLayout()
                WindowInsets.CONSUMED
            }
            paintBars()
        }
        return root
    }

    private fun night() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /** Dark icons on the white navigation ground by day; light ones on the navy status bar always. */
    private fun paintBars() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        bottomBar.setBackgroundColor(getColor(R.color.page))
        val light = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (night()) 0 else light, light or WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS)
    }

    /** First start without internet (later starts work offline from the site's own service worker cache). */
    private fun buildOffline(): View {
        val dp = { v: Float -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt() }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(getColor(R.color.board))
            visibility = View.GONE
            isClickable = true
        }
        val res = AppLang.resources(this)
        val message = TextView(this).apply {
            text = res.getString(R.string.offline_text)
            setTextColor(getColor(R.color.on_board))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            gravity = Gravity.CENTER
            setPadding(dp(28f), 0, dp(28f), dp(20f))
        }
        val retry = TextView(this).apply {
            text = res.getString(R.string.offline_retry)
            setTextColor(getColor(R.color.board))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            minHeight = dp(44f)
            setPadding(dp(18f), 0, dp(18f), 0)
            background = GradientDrawable().apply { setColor(getColor(R.color.on_board)); cornerRadius = dp(22f).toFloat() }
            isClickable = true
            isFocusable = true
            setOnClickListener { mainFailed = false; web.reload() }
        }
        box.addView(message, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        box.addView(retry, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        return box
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        paintBars()
    }

    /* ---------- The WebView ---------- */

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWeb() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            setGeolocationEnabled(true)
            // Larger system text reads larger on the page too (many users are older).
            textZoom = (resources.configuration.fontScale * 100).toInt().coerceIn(85, 200)
        }
        web.overScrollMode = View.OVER_SCROLL_NEVER
        WebBridge.install(web, WebBridge(this))
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return false
                if (AppConfig.isOurPage(request.url.toString())) return false
                openOutside(request.url)
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                mapReady = false
                mainFailed = false
            }

            override fun onPageFinished(view: WebView, url: String?) {
                mapReady = AppConfig.isMapPage(url)
                offline.visibility = if (mainFailed) View.VISIBLE else View.GONE
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) { mainFailed = true; offline.visibility = View.VISIBLE }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                if (origin.trimEnd('/') != AppConfig.ORIGIN) { callback.invoke(origin, false, false); return }
                if (hasLocation()) { callback.invoke(origin, true, false); return }
                pendingGeo = origin to callback
                requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), REQ_LOCATION)
            }

            override fun onGeolocationPermissionsHidePrompt() { pendingGeo = null }
        }
        web.setDownloadListener { url, _, _, _, _ -> openOutside(Uri.parse(url)) }
    }

    private fun hasLocation() =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_LOCATION) return
        val (origin, callback) = pendingGeo ?: return
        pendingGeo = null
        // Only while the app is in use; the page tells the visitor when it is refused ("A helyzeted nem érhető el…").
        callback.invoke(origin, grantResults.any { it == PackageManager.PERMISSION_GRANTED }, false)
    }

    /** Another site, a map route, a phone number, an e-mail address: the phone's own app for it. */
    private fun openOutside(uri: Uri) {
        val scheme = uri.scheme?.lowercase() ?: return
        val intent = when (scheme) {
            "https", "http" -> Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)
            "mailto", "geo" -> Intent(Intent.ACTION_VIEW, uri)
            "tel" -> Intent(Intent.ACTION_DIAL, uri)
            else -> return // intent:, file:, javascript:… never
        }
        try { startActivity(intent) } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, AppLang.resources(this).getString(R.string.no_app), Toast.LENGTH_LONG).show()
        }
    }

    /* ---------- Widgets' church links, the back button ---------- */

    private fun churchOf(intent: Intent?): Long? =
        intent?.takeIf { it.action == ACTION_OPEN_CHURCH }?.getLongExtra(EXTRA_CHURCH, 0L)?.takeIf { it > 0 }

    private fun openChurch(id: Long) {
        if (mapReady && AppConfig.isMapPage(web.url)) web.evaluateJavascript("window.HarangszoWeb&&HarangszoWeb.open($id)", null)
        else web.loadUrl(AppConfig.startUrl(id))
    }

    /** Back: the page first (an open church page, Gyors keresések or a sheet closes), then the page history, then leave. */
    @Deprecated("The app does not opt in to predictive back; onBackPressed is still delivered.")
    override fun onBackPressed() {
        if (mapReady && AppConfig.isMapPage(web.url)) {
            web.evaluateJavascript("(window.HarangszoWeb&&HarangszoWeb.back())===true") { handled -> if (handled != "true") historyBack() }
        } else historyBack()
    }

    private fun historyBack() {
        if (web.canGoBack()) web.goBack() else finish()
    }

    /* ---------- "Az alkalmazásról" (from the site's footer) ---------- */

    fun showAbout() {
        if (isFinishing) return
        val res = AppLang.resources(this)
        AlertDialog.Builder(this)
            .setTitle(res.getString(R.string.about_title))
            .setMessage(res.getString(R.string.about_version, BuildConfig.VERSION_NAME) + "\n\n" + res.getString(R.string.about_widgets))
            .setPositiveButton(res.getString(R.string.about_check)) { _, _ -> Updater.check(this, manual = true) }
            .setNegativeButton(res.getString(R.string.about_close), null)
            .show()
    }

    companion object {
        const val ACTION_OPEN_CHURCH = "io.github.szbaliint.harangszo.OPEN_CHURCH"
        const val EXTRA_CHURCH = "church"
        private const val REQ_LOCATION = 1
    }
}
