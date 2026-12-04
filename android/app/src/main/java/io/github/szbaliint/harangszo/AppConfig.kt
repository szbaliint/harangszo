package io.github.szbaliint.harangszo

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.net.Uri
import java.util.Locale

/** Where the app lives, and which pages of it open inside the app. */
object AppConfig {
    const val ORIGIN = "https://szbaliint.github.io"
    const val BASE = "$ORIGIN/harangszo/"
    const val VERSION_URL = "${BASE}app/version.json"
    private const val HOST = "szbaliint.github.io"
    private const val PATH = "/harangszo/"
    /** The parish portal and the admin open in the browser: they need file uploads and passwords, not the app's frame. */
    private val OUTSIDE = setOf("plebania.html", "admin.html")

    /** The first page: the map, told it runs in the app (?app=android&v=<versionCode>), optionally at a church. */
    fun startUrl(churchId: Long? = null): String =
        "$BASE?app=android&v=${BuildConfig.VERSION_CODE}" + if (churchId != null && churchId > 0) "#t=$churchId" else ""

    /** A page of the public site under https://szbaliint.github.io/harangszo/ (not the portal or the admin). */
    fun isOurPage(url: String?): Boolean {
        if (url == null) return false
        val u = try { Uri.parse(url) } catch (e: Exception) { return false }
        if (u.scheme != "https" || u.host != HOST || u.port != -1 || u.userInfo != null) return false
        val path = u.path ?: return false
        if (path != PATH.trimEnd('/') && !path.startsWith(PATH)) return false
        return path.substringAfterLast('/') !in OUTSIDE
    }

    /** The map itself (where the page's own HarangszoWeb answers): /harangszo/ or /harangszo/index.html. */
    fun isMapPage(url: String?): Boolean {
        if (!isOurPage(url)) return false
        val path = Uri.parse(url).path ?: return false
        return path == PATH || path == PATH.trimEnd('/') || path == "${PATH}index.html"
    }
}

/**
 * The app's language, as on the site: the language last chosen there (the snapshot's "lang"), else the phone's
 * (Hungarian for a Hungarian phone, English for any other, like lang.js).
 */
object AppLang {
    fun get(context: Context): String =
        SnapshotStore.lang(context) ?: if (Locale.getDefault().language == "hu") "hu" else "en"

    /** Resources in that language, for the native dialogs. */
    fun resources(context: Context): Resources {
        val conf = Configuration(context.resources.configuration)
        conf.setLocale(Locale.forLanguageTag(get(context)))
        return context.createConfigurationContext(conf).resources
    }
}
