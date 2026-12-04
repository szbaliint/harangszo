package io.github.szbaliint.harangszo

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * The update check: the site serves app/version.json ({versionCode, versionName, apkUrl, notes}); when it names a
 * newer version, a dialog offers it, and "Letöltés" opens the APK in the browser (Android's own download and install,
 * so the app needs no install permission). At most once a day on its own; any time from "Az alkalmazásról".
 */
object Updater {
    private const val PREFS = "updater"
    private const val LAST = "lastCheck"
    private const val DAY_MS = 24 * 60 * 60 * 1000L
    private const val MAX_BYTES = 16 * 1024
    /** Only a release asset of this repository: https://github.com/szbaliint/harangszo/releases/download/app-v1.1/harangszo-1.1.apk */
    private val APK = Regex("""^https://github\.com/szbaliint/harangszo/releases/download/app-v(\d+(?:\.\d+){0,3})/harangszo-\1\.apk$""")
    private val NAME = Regex("""^\d+(?:\.\d+){0,3}$""")
    private val io = Executors.newSingleThreadExecutor()
    private val main by lazy { Handler(Looper.getMainLooper()) }

    data class Release(val versionCode: Int, val versionName: String, val apkUrl: String, val notes: String)

    /** Parses version.json; null when anything in it is off (then nothing is offered). */
    fun parse(text: String, lang: String): Release? = try {
        val o = JSONObject(text)
        val code = o.getInt("versionCode")
        val name = o.getString("versionName")
        val url = o.getString("apkUrl")
        val m = APK.matchEntire(url)
        // Notes: a string, or {"hu": "…", "en": "…"}.
        val notes = o.optJSONObject("notes")?.let { it.optString(lang).ifEmpty { it.optString("hu") } } ?: o.optString("notes")
        if (code <= 0 || !NAME.matches(name) || m == null || m.groupValues[1] != name) null
        else Release(code, name, url, notes.take(1000))
    } catch (e: Exception) {
        null
    }

    fun maybeCheck(activity: MainActivity) {
        val prefs = activity.getSharedPreferences(PREFS, 0)
        if (System.currentTimeMillis() - prefs.getLong(LAST, 0L) < DAY_MS) return
        check(activity, manual = false)
    }

    fun check(activity: MainActivity, manual: Boolean) {
        val app = activity.applicationContext
        val lang = AppLang.get(app)
        io.execute {
            val release = try { fetch()?.let { parse(it, lang) } } catch (e: Exception) { null }
            if (release != null) app.getSharedPreferences(PREFS, 0).edit().putLong(LAST, System.currentTimeMillis()).apply()
            main.post {
                if (activity.isFinishing || activity.isDestroyed) return@post
                val res = AppLang.resources(activity)
                when {
                    release != null && release.versionCode > BuildConfig.VERSION_CODE -> offer(activity, release)
                    !manual -> Unit
                    release != null -> Toast.makeText(activity, res.getString(R.string.update_none), Toast.LENGTH_LONG).show()
                    else -> Toast.makeText(activity, res.getString(R.string.update_failed), Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun fetch(): String? {
        val c = URL(AppConfig.VERSION_URL).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            c.instanceFollowRedirects = false
            c.useCaches = false
            c.setRequestProperty("Cache-Control", "no-cache")
            if (c.responseCode != 200) return null
            val bytes = c.inputStream.use { it.readNBytesCompat(MAX_BYTES + 1) }
            return if (bytes.size > MAX_BYTES) null else String(bytes, Charsets.UTF_8)
        } finally {
            c.disconnect()
        }
    }

    private fun java.io.InputStream.readNBytesCompat(n: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(4096)
        while (out.size() < n) {
            val r = read(buf, 0, minOf(buf.size, n - out.size()))
            if (r < 0) break
            out.write(buf, 0, r)
        }
        return out.toByteArray()
    }

    private fun offer(activity: MainActivity, r: Release) {
        val res = AppLang.resources(activity)
        val message = listOf(r.notes.trim(), res.getString(R.string.update_how)).filter { it.isNotEmpty() }.joinToString("\n\n")
        AlertDialog.Builder(activity)
            .setTitle(res.getString(R.string.update_title, r.versionName))
            .setMessage(message)
            .setPositiveButton(res.getString(R.string.update_download)) { _, _ ->
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(r.apkUrl)).addCategory(Intent.CATEGORY_BROWSABLE))
                } catch (e: ActivityNotFoundException) {
                    Toast.makeText(activity, res.getString(R.string.no_app), Toast.LENGTH_LONG).show()
                }
            }
            .setNegativeButton(res.getString(R.string.update_later), null)
            .show()
    }
}
