package io.github.szbaliint.harangszo

/*
 * The widget snapshot the site sends (app.js widgetSnapshot(), format v1):
 *   { v: 1, generated: ISO, lang: "hu"|"en",
 *     origin: { lat, lon, label, mine } | null,              // mine: the visitor's own position ("Saját helyzetem")
 *     days:  { "YYYY-MM-DD": [ item… ] },                    // today + 6 days, the nearest 40 churches within 25 km
 *     saved: [ { id, name, days: { "YYYY-MM-DD": [ item… ] } } ],
 *     readings: [ { day, name, gospel, url } ] }             // 7 days; url only to igenaptar.katolikus.hu
 *   item = { t: "HH:MM", end: "HH:MM"|null, k: "mass"|"rorate"|"conf"|"ador", w: "mise", id, name, walk: min|null, dist: km }
 * Plain data here (no Android types), so the widgets' choices are tested on the JVM.
 */
data class Item(
    val t: String,
    val end: String?,
    val k: String,
    val w: String,
    val id: Long,
    val name: String,
    val walk: Int?,
    val dist: Double,
)

data class Origin(val lat: Double, val lon: Double, val label: String, val mine: Boolean)

data class SavedChurch(val id: Long, val name: String, val days: Map<String, List<Item>>)

data class Reading(val day: String, val name: String, val gospel: String, val url: String)

data class Snapshot(
    val generatedMillis: Long,
    val lang: String,
    val origin: Origin?,
    val days: Map<String, List<Item>>,
    val saved: List<SavedChurch>,
    val readings: List<Reading>,
)
