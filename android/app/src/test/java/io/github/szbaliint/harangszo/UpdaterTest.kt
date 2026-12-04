package io.github.szbaliint.harangszo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class UpdaterTest {
    private val url = "https://github.com/szbaliint/harangszo/releases/download/app-v1.1/harangszo-1.1.apk"

    @Test fun readsTheSitesVersionFile() {
        val r = Updater.parse("""{"versionCode":2,"versionName":"1.1","apkUrl":"$url","notes":"Javítások"}""", "hu")!!
        assertEquals(2, r.versionCode)
        assertEquals("1.1", r.versionName)
        assertEquals(url, r.apkUrl)
        assertEquals("Javítások", r.notes)
        val en = Updater.parse("""{"versionCode":2,"versionName":"1.1","apkUrl":"$url","notes":{"hu":"Javítások","en":"Fixes"}}""", "en")!!
        assertEquals("Fixes", en.notes)
    }

    @Test fun offersOnlyThisRepositorysReleaseOfThatVersion() {
        assertNull(Updater.parse("""{"versionCode":2,"versionName":"1.1","apkUrl":"https://example.com/harangszo-1.1.apk"}""", "hu"))
        assertNull(Updater.parse("""{"versionCode":2,"versionName":"1.1","apkUrl":"http://github.com/szbaliint/harangszo/releases/download/app-v1.1/harangszo-1.1.apk"}""", "hu"))
        assertNull(Updater.parse("""{"versionCode":2,"versionName":"1.2","apkUrl":"$url"}""", "hu"))
        assertNull(Updater.parse("""{"versionCode":0,"versionName":"1.1","apkUrl":"$url"}""", "hu"))
        assertNull(Updater.parse("not json", "hu"))
    }
}
