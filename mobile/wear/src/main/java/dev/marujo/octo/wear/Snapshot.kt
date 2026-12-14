package dev.marujo.octo.wear

import org.json.JSONArray
import org.json.JSONObject

data class WatchDevice(val id: String, val name: String, val phase: String)

data class WatchAgent(
    val id: Int,
    val name: String,
    val kind: String,
    val state: String,
    val project: String,
    val doing: String,
    val session: String,
    val since: Long?,
    val talks: Boolean,
)

data class WatchRequest(
    val key: String,
    val kind: String,
    val decision: Int?,
    val agent: Int?,
    val bot: Int?,
    val name: String,
    val agentKind: String,
    val project: String,
    val question: String,
    val detail: String,
    val since: Long,
    val onWatch: Boolean,
    val note: String,
)

data class WatchRun(val result: String, val text: String, val duration: Long?, val at: Long)

data class WatchBot(
    val id: Int,
    val name: String,
    val color: String,
    val state: String,
    val project: String,
    val next: Long?,
    val last: WatchRun?,
)

data class WatchUsage(val kind: String, val name: String, val window: String, val used: Double, val resetsAt: Long?)

data class WatchSpend(val total: Long, val from: String, val to: String, val days: List<Long>)

data class WatchOcto(val online: Boolean, val enabled: Boolean, val thinking: Boolean, val said: String?)

data class WatchCounts(val agents: Int, val working: Int, val needs: Int, val bots: Int)

data class WatchSnapshot(
    val at: Long,
    val linked: Boolean,
    val device: String?,
    val devices: List<WatchDevice>,
    val agents: List<WatchAgent>,
    val requests: List<WatchRequest>,
    val bots: List<WatchBot>,
    val usage: List<WatchUsage>,
    val spend: WatchSpend?,
    val octo: WatchOcto?,
    val focusUntil: Long?,
    val focused: Boolean,
    val quiet: List<String>,
    val counts: WatchCounts,
) {
    val current: WatchDevice? get() = devices.firstOrNull { it.id == device }
    val live: Boolean get() = current?.phase == LIVE

    companion object {
        const val LIVE = "live"
        val EMPTY = WatchSnapshot(0, false, null, emptyList(), emptyList(), emptyList(), emptyList(), emptyList(), null, null, null, false, emptyList(), WatchCounts(0, 0, 0, 0))

        fun parse(text: String): WatchSnapshot? = try {
            read(JSONObject(text))
        } catch (error: org.json.JSONException) {
            null
        }

        private fun read(json: JSONObject): WatchSnapshot {
            val counts = json.getJSONObject("counts")
            return WatchSnapshot(
                at = json.getLong("at"),
                linked = json.getBoolean("linked"),
                device = json.text("device"),
                devices = json.getJSONArray("devices").map { WatchDevice(it.getString("id"), it.getString("name"), it.getString("phase")) },
                agents = json.getJSONArray("agents").map {
                    WatchAgent(it.getInt("id"), it.getString("name"), it.getString("kind"), it.getString("state"), it.getString("project"), it.getString("doing"), it.getString("session"), it.long("since"), it.getBoolean("talks"))
                },
                requests = json.getJSONArray("requests").map {
                    WatchRequest(
                        it.getString("key"), it.getString("kind"), it.int("decision"), it.int("agent"), it.int("bot"), it.getString("name"), it.getString("agentKind"),
                        it.getString("project"), it.getString("question"), it.getString("detail"), it.getLong("since"), it.getBoolean("onWatch"), it.getString("note"),
                    )
                },
                bots = json.getJSONArray("bots").map { bot ->
                    val last = bot.optJSONObject("last")?.let { WatchRun(it.getString("result"), it.getString("text"), it.long("duration"), it.getLong("at")) }
                    WatchBot(bot.getInt("id"), bot.getString("name"), bot.getString("color"), bot.getString("state"), bot.getString("project"), bot.long("next"), last)
                },
                usage = json.getJSONArray("usage").map { WatchUsage(it.getString("kind"), it.getString("name"), it.getString("window"), it.getDouble("used"), it.long("resetsAt")) },
                spend = json.optJSONObject("spend")?.let { spend ->
                    val days = spend.getJSONArray("days")
                    WatchSpend(spend.getLong("total"), spend.getString("from"), spend.getString("to"), List(days.length()) { days.getLong(it) })
                },
                octo = json.optJSONObject("octo")?.let { WatchOcto(it.getBoolean("online"), it.getBoolean("enabled"), it.getBoolean("thinking"), it.text("said")) },
                focusUntil = json.long("focusUntil"),
                focused = json.getBoolean("focused"),
                quiet = json.getJSONArray("quiet").let { quiet -> List(quiet.length()) { quiet.getString(it) } },
                counts = WatchCounts(counts.getInt("agents"), counts.getInt("working"), counts.getInt("needs"), counts.getInt("bots")),
            )
        }
    }
}

sealed interface WatchNews {
    data class Done(val id: String, val ok: Boolean, val problem: String?) : WatchNews
    data class Conversation(val device: String, val agent: Int, val text: String?) : WatchNews

    companion object {
        fun parse(text: String): WatchNews? = try {
            val json = JSONObject(text)
            when (json.getString("type")) {
                "done" -> Done(json.getString("id"), json.getBoolean("ok"), json.text("problem"))
                "conversation" -> Conversation(json.getString("device"), json.getInt("agent"), json.text("text"))
                else -> null
            }
        } catch (error: org.json.JSONException) {
            null
        }
    }
}

private fun <T> JSONArray.map(read: (JSONObject) -> T): List<T> = List(length()) { read(getJSONObject(it)) }

private fun JSONObject.text(key: String): String? = if (isNull(key)) null else getString(key)

private fun JSONObject.long(key: String): Long? = if (isNull(key)) null else getDouble(key).toLong()

private fun JSONObject.int(key: String): Int? = if (isNull(key)) null else getInt(key)
