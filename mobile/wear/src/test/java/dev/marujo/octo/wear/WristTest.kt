package dev.marujo.octo.wear

import java.time.ZoneOffset
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WristTest {
    private val snapshot = """
        {"v":1,"at":1000,"linked":true,"device":"pc1",
         "devices":[{"id":"pc1","name":"Studio PC","phase":"live"},{"id":"mac","name":"MacBook","phase":"offline"}],
         "agents":[{"id":4,"name":"Codex","kind":"codex","state":"needs","project":"Site","doing":"","session":"main:4","since":900,"talks":true}],
         "requests":[{"key":"d9","kind":"decision","decision":9,"agent":4,"bot":null,"name":"Codex","agentKind":"codex","project":"Site","question":"Read README.md?","detail":"README.md","since":800,"onWatch":true,"note":""}],
         "bots":[{"id":1,"name":"Nightly QA","color":"#e85eb6","state":"idle","project":"octo","next":null,"last":{"result":"passed","text":"28 tests passed","duration":192000,"at":5}}],
         "usage":[{"kind":"claude","name":"Claude","window":"5h","used":72,"resetsAt":null}],
         "spend":{"total":18400000,"from":"2026-12-08","to":"2026-12-14","days":[1,2,3,4,5,6,7]},
         "octo":{"online":true,"enabled":true,"thinking":false,"said":null},
         "focusUntil":null,"focused":false,"quiet":["finished"],
         "counts":{"agents":1,"working":0,"needs":1,"bots":1}}
    """.trimIndent()

    @Test
    fun readsWhatThePhoneSends() {
        val read = WatchSnapshot.parse(snapshot)!!
        assertEquals("Studio PC", read.current?.name)
        assertTrue(read.live)
        assertEquals(9, read.requests.single().decision)
        assertNull(read.requests.single().bot)
        assertEquals(192000L, read.bots.single().last?.duration)
        assertEquals(listOf("finished"), read.quiet)
        assertEquals(18400000L, read.spend?.total)
        assertNull(read.octo?.said)
    }

    @Test
    fun ignoresWhatItCannotRead() {
        assertNull(WatchSnapshot.parse("not json"))
        assertNull(WatchSnapshot.parse("{\"at\":1}"))
        assertNull(WatchNews.parse("{\"type\":\"other\"}"))
        assertEquals(WatchNews.Done("a", false, "No connection to this computer."), WatchNews.parse("{\"type\":\"done\",\"id\":\"a\",\"ok\":false,\"problem\":\"No connection to this computer.\"}"))
        assertEquals(WatchNews.Conversation("pc1", 4, null), WatchNews.parse("{\"type\":\"conversation\",\"device\":\"pc1\",\"agent\":4,\"text\":null}"))
    }

    @Test
    fun asksCarryTheIdTheComputerAndTheSession() {
        val agent = WatchSnapshot.parse(snapshot)!!.agents.single()
        val say = JSONObject(Asks.say("m1", "pc1", agent, "Summarize"))
        assertEquals("say", say.getString("type"))
        assertEquals("main:4", say.getString("session"))
        assertEquals("pc1", say.getString("device"))
        val answer = JSONObject(Asks.answer("a1", "pc1", 9, false))
        assertFalse(answer.getBoolean("allow"))
        assertTrue(JSONObject(Asks.focus("f", "pc1", null)).isNull("until"))
        assertTrue(JSONObject(Asks.open("pc1", null)).isNull("agent"))
        assertEquals("failures", JSONObject(Asks.quiet("q", "pc1", AlertKind.FAILURES, true)).getString("kind"))
    }

    @Test
    fun theTileAndTheComplicationSayWhoIsWaiting() {
        val read = WatchSnapshot.parse(snapshot)!!
        assertEquals(TileLines("Octo", "1 request pending", "0 agents working", "Open queue", true), TileLines.of(read))
        assertEquals("Octo · 1 request", Words.glance(read))
        assertEquals(Glance(1, 0, 1, "1", "Octo · 1 request"), Glance.of(read))
        assertEquals("Not linked", TileLines.of(WatchSnapshot.EMPTY).first)
        assertEquals("–", Glance.of(WatchSnapshot.EMPTY).count)
        assertEquals("No connection", TileLines.of(read.copy(devices = read.devices.map { it.copy(phase = "offline") })).first)
    }

    @Test
    fun timesAndMoneyReadNaturally() {
        assertEquals("just now", Words.ago(1000, 1500))
        assertEquals("2 min ago", Words.ago(0, 120_000))
        assertEquals("3 h ago", Words.ago(0, 3 * 3_600_000L))
        assertEquals("3 min 12 s", Words.duration(192_000))
        assertEquals("$18.40", Words.money(18_400_000))
        assertEquals("8 Dec – 14 Dec", Words.range("2026-12-08", "2026-12-14"))
        assertEquals("Renews in 2 h", Words.renews(2 * 3_600_000L, 0))
        assertEquals("Renews in 5 min", Words.renews(300_000, 0))
        assertEquals("At 23:00", Words.next(23 * 3_600_000L, 0, ZoneOffset.UTC))
        assertEquals("Tomorrow, 09:00", Words.next(33 * 3_600_000L, 0, ZoneOffset.UTC))
        assertEquals("Manual", Words.next(null, 0, ZoneOffset.UTC))
    }
}
