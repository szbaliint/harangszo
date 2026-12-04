package io.github.szbaliint.harangszo

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Reads a snapshot defensively: the text comes from a web page, so anything malformed, too big or out of range is
 * dropped (a bad item, a bad day, or the whole snapshot when its frame is wrong), never trusted.
 */
object SnapshotParser {
    const val MAX_CHARS = 300_000
    private const val MAX_DAYS = 8
    private const val MAX_ITEMS_PER_DAY = 400
    private const val MAX_SAVED = 60
    private const val MAX_READINGS = 14
    private val DAY = Regex("""^\d{4}-\d{2}-\d{2}$""")
    private val TIME = Regex("""^([01]\d|2[0-3]):[0-5]\d$""")
    private val KINDS = setOf("mass", "rorate", "conf", "ador")
    /** The only host a Gospel link may lead to (app.js READ_HOST). */
    private val READ_URL = Regex("""^https://igenaptar\.katolikus\.hu/[^\s"'<>`]*$""")

    /** The snapshot, or null when the text is not a usable v1 snapshot. */
    fun parse(text: String?): Snapshot? {
        if (text == null || text.length > MAX_CHARS) return null
        return try {
            val o = JSONObject(text)
            if (o.optInt("v", 0) != 1) return null
            val generated = Instant.parse(o.getString("generated")).toEpochMilli()
            val lang = if (o.optString("lang") == "en") "en" else "hu"
            Snapshot(
                generatedMillis = generated,
                lang = lang,
                origin = origin(o.optJSONObject("origin")),
                days = days(o.optJSONObject("days")),
                saved = saved(o.optJSONArray("saved")),
                readings = readings(o.optJSONArray("readings")),
            )
        } catch (e: Exception) {
            null
        }
    }

    private fun str(o: JSONObject, key: String, max: Int): String {
        val v = o.opt(key)
        return if (v is String) v.trim().take(max) else ""
    }

    private fun origin(o: JSONObject?): Origin? {
        if (o == null) return null
        val lat = o.optDouble("lat", Double.NaN)
        val lon = o.optDouble("lon", Double.NaN)
        if (!lat.isFinite() || !lon.isFinite() || lat !in -90.0..90.0 || lon !in -180.0..180.0) return null
        return Origin(lat, lon, str(o, "label", 80), o.optBoolean("mine", false))
    }

    private fun item(o: JSONObject?): Item? {
        if (o == null) return null
        val t = str(o, "t", 5)
        val k = str(o, "k", 10)
        val id = o.optLong("id", 0L)
        val name = str(o, "name", 200)
        if (!TIME.matches(t) || k !in KINDS || id <= 0L || name.isEmpty()) return null
        val end = str(o, "end", 5).takeIf { TIME.matches(it) }
        val walk = if (o.isNull("walk")) null else o.optInt("walk", -1).takeIf { it in 1..120 }
        val dist = o.optDouble("dist", Double.NaN).takeIf { it.isFinite() && it >= 0 && it < 1000 } ?: return null
        val w = str(o, "w", 40)
        return Item(t, end, k, w, id, name, walk, dist)
    }

    private fun items(a: JSONArray?): List<Item> {
        if (a == null) return emptyList()
        val out = ArrayList<Item>()
        for (n in 0 until minOf(a.length(), MAX_ITEMS_PER_DAY)) item(a.optJSONObject(n))?.let(out::add)
        return out
    }

    private fun days(o: JSONObject?): Map<String, List<Item>> {
        if (o == null) return emptyMap()
        val out = LinkedHashMap<String, List<Item>>()
        for (key in o.keys().asSequence().filter { DAY.matches(it) }.sorted().take(MAX_DAYS)) out[key] = items(o.optJSONArray(key))
        return out
    }

    private fun saved(a: JSONArray?): List<SavedChurch> {
        if (a == null) return emptyList()
        val out = ArrayList<SavedChurch>()
        for (n in 0 until minOf(a.length(), MAX_SAVED)) {
            val o = a.optJSONObject(n) ?: continue
            val id = o.optLong("id", 0L)
            val name = str(o, "name", 200)
            if (id <= 0L || name.isEmpty()) continue
            out.add(SavedChurch(id, name, days(o.optJSONObject("days"))))
        }
        return out
    }

    private fun readings(a: JSONArray?): List<Reading> {
        if (a == null) return emptyList()
        val out = ArrayList<Reading>()
        for (n in 0 until minOf(a.length(), MAX_READINGS)) {
            val o = a.optJSONObject(n) ?: continue
            val day = str(o, "day", 10)
            if (!DAY.matches(day)) continue
            val url = str(o, "url", 500).takeIf { READ_URL.matches(it) } ?: ""
            out.add(Reading(day, str(o, "name", 200), str(o, "gospel", 60), url))
        }
        return out
    }
}
