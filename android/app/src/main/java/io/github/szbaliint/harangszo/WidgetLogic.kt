package io.github.szbaliint.harangszo

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/**
 * What each widget shows, worked out from the stored snapshot and the CURRENT time: past times drop out, the pass is
 * chosen as on the site (app.js departures()), "indulj HH:MM" is the start minus the walk. Absolute times only, never a
 * ticking countdown. Pure Kotlin (no Android types): WidgetLogicTest runs it on the JVM.
 */
object WidgetLogic {
    /** "indulj HH:MM" turns amber this many minutes before the time to leave (app.js LEAVE_SOON). */
    const val LEAVE_SOON = 15
    /** A snapshot older than this asks to open the app. */
    const val STALE_DAYS = 7L
    val MASS = setOf("mass", "rorate")
    val CONF = setOf("conf")
    val ANY = setOf("mass", "rorate", "conf", "ador")

    /** "HH:MM" in minutes since midnight; midnight ("00:00", the Christmas Eve midnight Mass) is the day's end, 1440. */
    fun mins(t: String): Int {
        val h = t.substring(0, 2).toInt()
        val m = t.substring(3, 5).toInt()
        return if (h == 0 && m == 0) 1440 else h * 60 + m
    }
    fun showT(t: String) = if (t == "00:00") "24:00" else t
    fun hhmm(m: Int) = "%02d:%02d".format(m / 60, m % 60)
    fun minuteOf(now: LocalDateTime) = now.hour * 60 + now.minute

    /** One time of today: start and end in minutes, going on now, when to leave (start minus the walk). */
    data class Dep(val item: Item, val start: Int, val end: Int?, val running: Boolean, val leave: Int?)

    /**
     * Today's times of these kinds still to come or going on, ranked by start (then distance); the same time twice at
     * one church is one (app.js departures()).
     */
    fun deps(items: List<Item>, kinds: Set<String>, m: Int): List<Dep> {
        val seen = HashSet<String>()
        val out = ArrayList<Dep>()
        for (i in items) {
            if (i.k !in kinds) continue
            val start = mins(i.t)
            val end = i.end?.let(::mins)
            val running = end != null && start <= m && m < end
            if (!running && start < m) continue
            val group = if (i.k in MASS) "mass" else i.k
            if (!seen.add("${i.id}|$group|${i.t}|${i.end ?: ""}")) continue
            out.add(Dep(i, start, end, running, i.walk?.let { start - it }))
        }
        out.sortWith(compareBy<Dep>({ it.start }, { it.item.dist }))
        return out
    }

    private val byDist = compareBy<Dep>({ it.item.dist }, { it.start })

    /** The site's pass: the earliest still reachable on foot, else the nearest still to come, else the nearest going on. */
    fun pickPass(deps: List<Dep>, m: Int): Dep? =
        deps.firstOrNull { !it.running && it.leave != null && it.leave >= m }
            ?: deps.filter { !it.running }.minWithOrNull(byDist)
            ?: deps.filter { it.running }.minWithOrNull(byDist)

    /**
     * Confession now or soon: one going on within walking distance (the nearest), else the site's pass rule (the
     * earliest still reachable on foot, else the nearest to come), else the nearest going on farther away.
     */
    fun pickConfession(deps: List<Dep>, m: Int): Dep? =
        deps.filter { it.running && it.item.walk != null }.minWithOrNull(byDist)
            ?: deps.filter { !it.running }.let { up -> up.firstOrNull { it.leave != null && it.leave >= m } ?: up.minWithOrNull(byDist) }
            ?: deps.filter { it.running }.minWithOrNull(byDist)

    /** The first time of a day (for "Holnap: 07:00 …"): the earliest, then the nearest. */
    fun firstOf(items: List<Item>, kinds: Set<String>): Item? =
        items.filter { it.k in kinds }.minWithOrNull(compareBy<Item>({ mins(it.t) }, { it.dist }))

    enum class ChipKind { GO, NOW, REST }
    data class Chip(val kind: ChipKind, val text: String)

    /**
     * The pill: red "most tart" while it goes on; amber "indulj 17:52" when the time to leave is at most a quarter of an
     * hour away; otherwise a quiet "indulás 17:52-kor", or "Következő" when it cannot be reached on foot in time.
     */
    fun chipOf(d: Dep, m: Int, words: Words): Chip {
        if (d.running) return Chip(ChipKind.NOW, words.stNow)
        val lv = d.leave
        if (lv != null && lv >= m && lv - m <= LEAVE_SOON) return Chip(ChipKind.GO, if (lv - m <= 1) words.stLeaveNow else words.stLeave(hhmm(lv)))
        if (lv != null && lv >= m) return Chip(ChipKind.REST, words.stLeaveAt(hhmm(lv)))
        return Chip(ChipKind.REST, words.next)
    }

    /** "mise", "gyónás 18:15-ig" (the board's grey line). */
    fun kindLine(i: Item, words: Words) = i.w + if (i.end != null && i.k !in MASS) " " + words.until(showT(i.end)) else ""
    /** "mise · 650 m · 8 p". */
    fun metaOf(i: Item, words: Words) = listOfNotNull(kindLine(i, words).ifBlank { null }, words.km(i.dist), i.walk?.let(words::walk)).joinToString(" · ")

    /**
     * A card (widgets 1 and 4): either a time (chip, time, church, meta; tap = the church) or a message under the
     * widget's title (tap = the church of "Holnap: …" when there is one, else the app).
     */
    data class Card(
        val title: String,
        val chip: Chip? = null,
        val time: String? = null,
        val name: String? = null,
        val meta: String? = null,
        val message: String? = null,
        val churchId: Long? = null,
    )

    fun isStale(s: Snapshot, now: LocalDateTime, zone: ZoneId): Boolean {
        val gen = java.time.Instant.ofEpochMilli(s.generatedMillis).atZone(zone).toLocalDateTime()
        return gen.plusDays(STALE_DAYS).isBefore(now)
    }

    private fun dayKey(d: LocalDate) = d.toString() // ISO "YYYY-MM-DD", as app.js ymd()

    fun nextMassCard(s: Snapshot?, now: LocalDateTime, zone: ZoneId, deviceLang: String) =
        nearCard(s, now, zone, deviceLang, MASS, { it.titleNext }, { it.noMoreMass }, ::pickPass)

    fun confessionCard(s: Snapshot?, now: LocalDateTime, zone: ZoneId, deviceLang: String) =
        nearCard(s, now, zone, deviceLang, CONF, { it.titleConf }, { it.noMoreConf }, ::pickConfession)

    private fun nearCard(
        s: Snapshot?, now: LocalDateTime, zone: ZoneId, deviceLang: String, kinds: Set<String>,
        title: (Words) -> String, noMore: (Words) -> String, pick: (List<Dep>, Int) -> Dep?,
    ): Card {
        val words = Words.of(s?.lang ?: deviceLang)
        if (s == null || s.origin == null || !s.origin.mine) return Card(title(words), message = words.noPosition)
        val today = s.days[dayKey(now.toLocalDate())]
        if (today == null || isStale(s, now, zone)) return Card(title(words), message = words.stale)
        val m = minuteOf(now)
        val d = pick(deps(today, kinds, m), m)
        if (d != null) return Card(title(words), chipOf(d, m, words), showT(d.item.t), d.item.name, metaOf(d.item, words), churchId = d.item.id)
        // Nothing more today: the first one tomorrow, when the snapshot has tomorrow.
        val next = s.days[dayKey(now.toLocalDate().plusDays(1))]?.let { firstOf(it, kinds) }
        if (next != null) return Card(title(words), message = noMore(words) + "\n" + words.tomorrow(showT(next.t), next.name), churchId = next.id)
        return Card(title(words), message = if (s.days.values.all { it.isEmpty() }) words.noneNear else noMore(words))
    }

    /** A row of the saved board: time | church + kind | pill (red while it goes on; the day when it is not today). */
    data class Row(val time: String, val name: String, val sub: String, val chip: Chip?, val churchId: Long)
    data class Board(val title: String, val rows: List<Row>, val message: String?)

    /**
     * The saved churches' next times (any of Mass, confession, adoration), the soonest first; a church with nothing in
     * the snapshot's days goes last with "–".
     */
    fun savedBoard(s: Snapshot?, now: LocalDateTime, zone: ZoneId, deviceLang: String, maxRows: Int): Board {
        val words = Words.of(s?.lang ?: deviceLang)
        if (s == null || isStale(s, now, zone)) return Board(words.titleSaved, emptyList(), words.stale)
        if (s.saved.isEmpty()) return Board(words.titleSaved, emptyList(), words.savedEmpty)
        val m = minuteOf(now)
        val date = now.toLocalDate()
        data class Next(val c: SavedChurch, val offset: Int, val dep: Dep?)
        val list = s.saved.map { c ->
            var found: Next? = null
            for (off in 0..6) {
                val items = c.days[dayKey(date.plusDays(off.toLong()))] ?: continue
                val d = deps(items, ANY, if (off == 0) m else 0).firstOrNull()
                if (d != null) { found = Next(c, off, d); break }
            }
            found ?: Next(c, Int.MAX_VALUE, null)
        }.sortedWith(compareBy<Next>({ it.offset }, { it.dep?.start ?: 0 }))
        val rows = list.take(maxRows).map { n ->
            val d = n.dep
            if (d == null) Row("–", n.c.name, words.noTimes, null, n.c.id)
            else {
                val chip = when {
                    n.offset == 0 && d.running -> Chip(ChipKind.NOW, words.stNow)
                    n.offset == 0 -> null
                    else -> Chip(ChipKind.REST, words.dayWord(n.offset, date.plusDays(n.offset.toLong()).dayOfWeek.value % 7))
                }
                Row(showT(d.item.t), n.c.name, kindLine(d.item, words), chip, n.c.id)
            }
        }
        return Board(words.titleSaved, rows, null)
    }

    /** Today's Gospel: "Mai evangélium: Mt 8,5-11", the day's name, the igenaptar link. */
    data class Gospel(val title: String, val line: String, val url: String?)

    fun gospel(s: Snapshot?, now: LocalDateTime, zone: ZoneId, deviceLang: String): Gospel {
        val words = Words.of(s?.lang ?: deviceLang)
        val r = s?.readings?.firstOrNull { it.day == dayKey(now.toLocalDate()) }
        if (s == null || r == null || isStale(s, now, zone)) return Gospel(words.gospelToday, words.stale, null)
        val title = if (r.gospel.isNotEmpty()) "${words.gospelToday}: ${r.gospel}${words.gospelLang}" else words.gospelToday
        return Gospel(title, r.name, r.url.ifEmpty { null })
    }

    /**
     * When the widgets next change: the next start, end, time to leave or quarter of an hour before it, of today's
     * times (near and saved), or midnight, or the moment the snapshot grows stale; at least a minute from now.
     */
    fun nextChange(s: Snapshot?, now: LocalDateTime, zone: ZoneId): LocalDateTime {
        val date = now.toLocalDate()
        val midnight = date.plusDays(1).atStartOfDay()
        if (s == null) return midnight
        val m = minuteOf(now)
        val key = dayKey(date)
        val today = (s.days[key] ?: emptyList()) + s.saved.flatMap { it.days[key] ?: emptyList() }
        var best = 1440
        for (i in today) {
            val start = mins(i.t)
            val marks = listOfNotNull(start, i.end?.let(::mins), i.walk?.let { start - it }, i.walk?.let { start - it - LEAVE_SOON })
            // A time stays shown through its start minute; it drops out at the next.
            for (x in marks) { val at = if (x == start) x + 1 else x; if (at > m && at < best) best = at }
        }
        var next = if (best >= 1440) midnight else date.atTime(LocalTime.of(best / 60, best % 60))
        val staleAt = java.time.Instant.ofEpochMilli(s.generatedMillis).atZone(zone).toLocalDateTime().plusDays(STALE_DAYS).plusMinutes(1)
        if (staleAt.isAfter(now) && staleAt.isBefore(next)) next = staleAt
        val floor = now.plusMinutes(1)
        return if (next.isBefore(floor)) floor else next
    }
}
