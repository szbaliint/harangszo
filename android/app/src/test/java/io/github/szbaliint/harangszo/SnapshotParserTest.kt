package io.github.szbaliint.harangszo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SnapshotParserTest {
    private val good = """
        {"v":1,"generated":"2026-12-02T08:00:00.000Z","lang":"en",
         "origin":{"lat":47.5,"lon":19.05,"label":"your location","mine":true},
         "days":{"2026-12-02":[
            {"t":"18:00","end":null,"k":"mass","w":"Mass","id":12,"name":"St Anne","walk":8,"dist":0.65},
            {"t":"17:00","end":"18:15","k":"conf","w":"confession","id":13,"name":"Franciscans","walk":null,"dist":3.2},
            {"t":"25:00","k":"mass","id":14,"name":"Bad time","dist":1},
            {"t":"18:00","k":"party","id":15,"name":"Bad kind","dist":1},
            {"t":"18:00","k":"mass","id":-1,"name":"Bad id","dist":1}
         ],"not-a-day":[]},
         "saved":[{"id":12,"name":"St Anne","days":{"2026-12-02":[{"t":"18:00","k":"mass","w":"Mass","id":12,"name":"St Anne","walk":8,"dist":0.65}]}},{"id":0,"name":"x"}],
         "readings":[{"day":"2026-12-02","name":"Wednesday","gospel":"Mt 15,29-37","url":"https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-02"},
                     {"day":"2026-12-03","name":"x","gospel":"y","url":"https://evil.example/igenaptar.katolikus.hu/"}]}
    """.trimIndent()

    @Test fun readsAGoodSnapshotAndDropsWhatIsWrong() {
        val s = SnapshotParser.parse(good)
        assertNotNull(s)
        s!!
        assertEquals("en", s.lang)
        assertTrue(s.origin!!.mine)
        assertEquals(setOf("2026-12-02"), s.days.keys)
        val items = s.days.getValue("2026-12-02")
        assertEquals(listOf(12L, 13L), items.map { it.id })
        assertEquals(8, items[0].walk)
        assertNull(items[0].end)
        assertNull(items[1].walk)
        assertEquals("18:15", items[1].end)
        assertEquals(1, s.saved.size)
        assertEquals("https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-02", s.readings[0].url)
        assertEquals("", s.readings[1].url) // only igenaptar links
    }

    @Test fun refusesWhatIsNotASnapshot() {
        assertNull(SnapshotParser.parse(null))
        assertNull(SnapshotParser.parse("not json"))
        assertNull(SnapshotParser.parse("""{"v":2,"generated":"2026-12-02T08:00:00Z"}"""))
        assertNull(SnapshotParser.parse("""{"v":1,"generated":"yesterday"}"""))
        assertNull(SnapshotParser.parse("x".repeat(SnapshotParser.MAX_CHARS + 1)))
        // A bad origin is no origin (the widgets then ask for the position).
        val s = SnapshotParser.parse("""{"v":1,"generated":"2026-12-02T08:00:00Z","origin":{"lat":"x","lon":19}}""")
        assertNull(s!!.origin)
        assertEquals("hu", s.lang)
    }
}
