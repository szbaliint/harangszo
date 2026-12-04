package io.github.szbaliint.harangszo

/**
 * The widgets' words, in the language chosen on the site (the snapshot's "lang"), the same words as app.js T:
 * "indulj 17:52", "most tart", "7 p", "1,3 km", "gyónás 18:15-ig". Plain Kotlin, so the tests can read them.
 */
class Words private constructor(val lang: String) {
    private val hu = lang != "en"
    private val nb = ' ' // a number and its unit never part at a line break (app.js NB)

    // The status pill (app.js statusOf / passStatus).
    val stNow = if (hu) "most tart" else "now on"
    val stLeaveNow = if (hu) "indulj most" else "leave now"
    fun stLeave(tm: String) = if (hu) "indulj $tm" else "leave $tm"
    fun stLeaveAt(tm: String) = if (hu) "indulás $tm-kor" else "leave at $tm"
    val next = if (hu) "Következő" else "Next"

    // Numbers: "140 m", "1,3 km", "7 p" (app.js kmText, walkShort).
    fun km(d: Double): String = when {
        d < 1 -> "${Math.round(d * 1000 / 10) * 10}${nb}m"
        d < 10 -> String.format(java.util.Locale.ROOT, "%.1f", d).replace(".", if (hu) "," else ".") + "${nb}km"
        else -> "${Math.round(d)}${nb}km"
    }
    fun walk(n: Int) = if (hu) "$n${nb}p" else "$n${nb}min"
    fun until(tm: String) = if (hu) "$tm-ig" else "until $tm"

    // Titles of the widgets (shown with an empty state, and over the saved board).
    val titleNext = if (hu) "Következő mise" else "Next Mass"
    val titleConf = if (hu) "Gyónás" else "Confession"
    val titleSaved = if (hu) "Mentett" else "Saved"
    val gospelToday = if (hu) "Mai evangélium" else "Today's Gospel"
    val gospelLang = if (hu) "" else " (Hungarian)"

    // Empty states.
    val noPosition = if (hu) "Nyisd meg az alkalmazást, és koppints a Saját helyzetemre." else "Open the app and tap My location."
    val stale = if (hu) "Nyisd meg az alkalmazást a frissítéshez." else "Open the app to refresh."
    val noMoreMass = if (hu) "Ma már nincs több ismert mise a közelben." else "No more known Mass nearby today."
    val noMoreConf = if (hu) "Ma már nincs több ismert gyóntatás a közelben." else "No more known confession nearby today."
    val noneNear = if (hu) "A közelben a héten nincs ismert időpont." else "No known times nearby this week."
    fun tomorrow(tm: String, name: String) = if (hu) "Holnap: $tm · $name" else "Tomorrow: $tm · $name"
    val savedEmpty = if (hu) "Még nincs mentett templom. A templom oldalán a Mentés gombbal teheted ide." else "No saved churches yet. Tap Save on a church's page to keep it here."
    val noTimes = if (hu) "nincs ismert időpont a héten" else "no known times this week"

    // A day after today, for the saved board's pill: "holnap", "szerda" ("tomorrow", "Wed").
    fun dayWord(offset: Int, dow: Int): String = when {
        offset == 1 -> if (hu) "holnap" else "tomorrow"
        hu -> HU_DAYS[dow]
        else -> EN_DAYS[dow]
    }

    companion object {
        // Sunday first (app.js getDay order: 0 = Sunday).
        private val HU_DAYS = listOf("vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat")
        private val EN_DAYS = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
        private val HU = Words("hu")
        private val EN = Words("en")
        fun of(lang: String?): Words = if (lang == "en") EN else HU
    }
}
