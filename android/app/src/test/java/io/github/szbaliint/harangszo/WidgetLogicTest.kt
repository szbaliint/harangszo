package io.github.szbaliint.harangszo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset

class WidgetLogicTest {
    private val zone: ZoneId = ZoneOffset.UTC
    private val day = "2026-12-02" // a Wednesday
    private val tomorrow = "2026-12-03"
    private fun at(h: Int, m: Int) = LocalDateTime.of(2026, 12, 2, h, m)
    private val generated = at(8, 0).toInstant(ZoneOffset.UTC).toEpochMilli()

    private fun item(t: String, id: Long, dist: Double, walk: Int?, k: String = "mass", end: String? = null, w: String = if (k == "conf") "gyónás" else "mise") =
        Item(t, end, k, w, id, "Templom $id", walk, dist)

    private fun snap(days: Map<String, List<Item>>, mine: Boolean = true, lang: String = "hu", saved: List<SavedChurch> = emptyList(),
                     readings: List<Reading> = emptyList(), gen: Long = generated) =
        Snapshot(gen, lang, Origin(47.5, 19.05, if (mine) "a helyzeted" else "Budapest", mine), days, saved, readings)

    @Test fun minutesCountMidnightAsTheDaysEnd() {
        assertEquals(7 * 60, WidgetLogic.mins("07:00"))
        assertEquals(1440, WidgetLogic.mins("00:00"))
        assertEquals("24:00", WidgetLogic.showT("00:00"))
        assertEquals("17:52", WidgetLogic.hhmm(17 * 60 + 52))
    }

    @Test fun pastTimesDropAndTheSameTimeTwiceAtOneChurchIsOne() {
        val items = listOf(item("07:00", 1, 0.5, 6), item("18:00", 1, 0.5, 6), item("18:00", 1, 0.5, 6, k = "rorate"), item("17:00", 2, 1.0, 12))
        val d = WidgetLogic.deps(items, WidgetLogic.MASS, 17 * 60 + 30)
        assertEquals(listOf("18:00"), d.map { it.item.t })
    }

    @Test fun thePassIsTheEarliestStillReachableOnFoot() {
        // 17:40 now: the 17:50 one is 15 minutes' walk (leave 17:35, too late); the 18:00 one is 8 minutes (leave 17:52).
        val items = listOf(item("17:50", 1, 1.25, 15), item("18:00", 2, 0.65, 8), item("18:30", 3, 0.2, 3))
        val card = WidgetLogic.nextMassCard(snap(mapOf(day to items)), at(17, 40), zone, "hu")
        assertEquals("18:00", card.time)
        assertEquals("Templom 2", card.name)
        assertEquals(2L, card.churchId)
        assertEquals(WidgetLogic.ChipKind.GO, card.chip!!.kind)
        assertEquals("indulj 17:52", card.chip!!.text)
        assertEquals("mise · 650 m · 8 p", card.meta)
    }

    @Test fun leaveTimeFartherThanAQuarterOfAnHourIsQuietAndAbsolute() {
        val items = listOf(item("19:00", 1, 1.3, 16))
        val card = WidgetLogic.nextMassCard(snap(mapOf(day to items)), at(17, 0), zone, "hu")
        assertEquals(WidgetLogic.ChipKind.REST, card.chip!!.kind)
        assertEquals("indulás 18:44-kor", card.chip!!.text)
        assertEquals("mise · 1,3 km · 16 p", card.meta)
        val en = WidgetLogic.nextMassCard(snap(mapOf(day to items), lang = "en"), at(18, 40), zone, "hu")
        assertEquals("leave 18:44", en.chip!!.text)
        assertEquals("mise · 1.3 km · 16 min", en.meta)
        val now = WidgetLogic.nextMassCard(snap(mapOf(day to items)), at(18, 43), zone, "hu")
        assertEquals("indulj most", now.chip!!.text)
    }

    @Test fun nothingReachableOnFootFallsBackToTheNearestToCome() {
        val items = listOf(item("17:45", 1, 3.0, null), item("17:50", 2, 2.0, 24))
        val card = WidgetLogic.nextMassCard(snap(mapOf(day to items)), at(17, 40), zone, "hu")
        assertEquals("17:50", card.time)
        assertEquals("Következő", card.chip!!.text)
    }

    @Test fun nothingMoreTodaySaysTomorrowsFirst() {
        val days = mapOf(day to listOf(item("07:00", 1, 0.5, 6)), tomorrow to listOf(item("08:00", 2, 0.4, 5), item("06:30", 3, 2.0, 24)))
        val card = WidgetLogic.nextMassCard(snap(days), at(20, 0), zone, "hu")
        assertNull(card.time)
        assertEquals("Ma már nincs több ismert mise a közelben.\nHolnap: 06:30 · Templom 3", card.message)
        assertEquals(3L, card.churchId)
    }

    @Test fun noOwnPositionAsksForIt() {
        val card = WidgetLogic.nextMassCard(snap(mapOf(day to listOf(item("18:00", 1, 0.5, 6))), mine = false), at(17, 0), zone, "hu")
        assertEquals("Nyisd meg az alkalmazást, és koppints a Saját helyzetemre.", card.message)
        assertEquals("Open the app and tap My location.", WidgetLogic.nextMassCard(null, at(17, 0), zone, "en").message)
    }

    @Test fun aWeekOldSnapshotAsksToOpenTheApp() {
        val old = at(8, 0).minusDays(8).toInstant(ZoneOffset.UTC).toEpochMilli()
        val card = WidgetLogic.nextMassCard(snap(mapOf(day to listOf(item("18:00", 1, 0.5, 6))), gen = old), at(17, 0), zone, "hu")
        assertEquals("Nyisd meg az alkalmazást a frissítéshez.", card.message)
        // A day the snapshot does not cover is stale too.
        val other = WidgetLogic.nextMassCard(snap(mapOf("2026-11-20" to listOf(item("18:00", 1, 0.5, 6)))), at(17, 0), zone, "hu")
        assertEquals("Nyisd meg az alkalmazást a frissítéshez.", other.message)
    }

    @Test fun confessionGoingOnNowIsRedAndWinsOverOneToCome() {
        val items = listOf(item("17:00", 1, 0.8, 10, k = "conf", end = "18:15"), item("17:45", 2, 0.3, 4, k = "conf", end = "18:30"))
        val card = WidgetLogic.confessionCard(snap(mapOf(day to items)), at(17, 30), zone, "hu")
        assertEquals("17:00", card.time)
        assertEquals(WidgetLogic.ChipKind.NOW, card.chip!!.kind)
        assertEquals("most tart", card.chip!!.text)
        assertEquals("gyónás 18:15-ig · 800 m · 10 p", card.meta)
        // Once it is over, the next one today.
        val later = WidgetLogic.confessionCard(snap(mapOf(day to items)), at(18, 20), zone, "hu")
        assertEquals("17:45", later.time)
        assertEquals(WidgetLogic.ChipKind.NOW, later.chip!!.kind)
        val none = WidgetLogic.confessionCard(snap(mapOf(day to items), lang = "en"), at(18, 40), zone, "hu")
        assertEquals("Confession", none.title)
        assertTrue(none.message!!.startsWith("No more known confession nearby today."))
    }

    @Test fun confessionToComeUsesThePassRule() {
        val items = listOf(item("18:00", 1, 4.0, null, k = "conf", end = "19:00"), item("18:10", 2, 0.4, 5, k = "conf", end = "19:00"))
        val card = WidgetLogic.confessionCard(snap(mapOf(day to items)), at(17, 0), zone, "hu")
        assertEquals("18:10", card.time)
        assertEquals("indulás 18:05-kor", card.chip!!.text)
    }

    @Test fun savedBoardRanksTheSoonestFirstAndSaysTheDay() {
        val a = SavedChurch(10, "Bazilika", mapOf(day to listOf(item("07:00", 10, 1.0, 12)), tomorrow to listOf(item("08:00", 10, 1.0, 12))))
        val b = SavedChurch(11, "Ferencesek", mapOf(day to listOf(item("17:00", 11, 2.0, 24, k = "conf", end = "18:00", w = "gyónás"), item("18:00", 11, 2.0, 24))))
        val c = SavedChurch(12, "Kápolna", emptyMap())
        val board = WidgetLogic.savedBoard(snap(emptyMap(), saved = listOf(a, b, c)), at(17, 30), zone, "hu", 5)
        assertEquals(listOf("Ferencesek", "Bazilika", "Kápolna"), board.rows.map { it.name })
        assertEquals("17:00", board.rows[0].time)
        assertEquals("gyónás 18:00-ig", board.rows[0].sub)
        assertEquals("most tart", board.rows[0].chip!!.text)
        assertEquals("08:00", board.rows[1].time)
        assertEquals("holnap", board.rows[1].chip!!.text)
        assertEquals("–", board.rows[2].time)
        assertEquals(2, WidgetLogic.savedBoard(snap(emptyMap(), saved = listOf(a, b, c)), at(17, 30), zone, "hu", 2).rows.size)
        assertEquals("Még nincs mentett templom. A templom oldalán a Mentés gombbal teheted ide.",
            WidgetLogic.savedBoard(snap(emptyMap()), at(17, 30), zone, "hu", 5).message)
    }

    @Test fun savedBoardNamesALaterWeekday() {
        val a = SavedChurch(10, "Bazilika", mapOf("2026-12-05" to listOf(item("18:00", 10, 1.0, 12))))
        val board = WidgetLogic.savedBoard(snap(emptyMap(), saved = listOf(a), lang = "en"), at(9, 0), zone, "hu", 5)
        assertEquals("Sat", board.rows[0].chip!!.text)
    }

    @Test fun gospelOfTheDayWithItsLink() {
        val r = listOf(Reading(day, "Szent András apostol – Ü", "Mt 4,18-22", "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-02"))
        val g = WidgetLogic.gospel(snap(emptyMap(), readings = r), at(9, 0), zone, "hu")
        assertEquals("Mai evangélium: Mt 4,18-22", g.title)
        assertEquals("Szent András apostol – Ü", g.line)
        assertTrue(g.url!!.startsWith("https://igenaptar.katolikus.hu/"))
        val en = WidgetLogic.gospel(snap(emptyMap(), readings = r, lang = "en"), at(9, 0), zone, "hu")
        assertEquals("Today's Gospel: Mt 4,18-22 (Hungarian)", en.title)
        assertEquals("Nyisd meg az alkalmazást a frissítéshez.", WidgetLogic.gospel(snap(emptyMap()), at(9, 0), zone, "hu").line)
    }

    @Test fun theNextChangeIsTheNextLeaveOrStartOrMidnight() {
        val items = listOf(item("18:00", 1, 0.65, 8))
        val s = snap(mapOf(day to items))
        // 17:00: next is the quarter of an hour before leaving (17:52 - 15 = 17:37).
        assertEquals(at(17, 37), WidgetLogic.nextChange(s, at(17, 0), zone))
        assertEquals(at(17, 52), WidgetLogic.nextChange(s, at(17, 40), zone))
        assertEquals(at(18, 1), WidgetLogic.nextChange(s, at(17, 55), zone))
        assertEquals(at(0, 0).plusDays(1), WidgetLogic.nextChange(s, at(18, 30), zone))
        assertEquals(at(0, 0).plusDays(1), WidgetLogic.nextChange(null, at(18, 30), zone))
    }
}
