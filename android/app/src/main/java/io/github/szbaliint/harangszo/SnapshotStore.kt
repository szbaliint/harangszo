package io.github.szbaliint.harangszo

import android.content.Context
import android.util.AtomicFile
import java.io.File

/**
 * The last snapshot the site sent, kept in the app's private files (never backed up: see the manifest). It holds the
 * last position's nearby times and the saved list, nothing else; the widgets draw from it offline for a week.
 */
object SnapshotStore {
    private const val FILE = "widget-snapshot.json"
    @Volatile private var cached: Pair<Long, Snapshot?>? = null

    private fun file(context: Context) = AtomicFile(File(context.applicationContext.filesDir, FILE))

    /** Stores the text when it is a valid snapshot; true if it was stored. */
    @Synchronized
    fun save(context: Context, text: String): Boolean {
        val snap = SnapshotParser.parse(text) ?: return false
        val f = file(context)
        val out = f.startWrite()
        try {
            out.write(text.toByteArray(Charsets.UTF_8))
            f.finishWrite(out)
        } catch (e: Exception) {
            f.failWrite(out)
            return false
        }
        cached = f.baseFile.lastModified() to snap
        return true
    }

    /** The stored snapshot, or null (none yet, or unreadable). */
    @Synchronized
    fun load(context: Context): Snapshot? {
        val f = file(context)
        val base = f.baseFile
        if (!base.exists()) return null
        val stamp = base.lastModified()
        cached?.let { (t, s) -> if (t == stamp) return s }
        val snap = try { SnapshotParser.parse(String(f.readFully(), Charsets.UTF_8)) } catch (e: Exception) { null }
        cached = stamp to snap
        return snap
    }

    fun lang(context: Context): String? = load(context)?.lang
}
