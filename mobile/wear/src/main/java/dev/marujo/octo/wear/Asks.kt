package dev.marujo.octo.wear

import org.json.JSONObject

enum class AlertKind(val key: String, val title: String) {
    REQUESTS("requests", "Requests"),
    FINISHED("finished", "Finished"),
    FAILURES("failures", "Failures"),
}

object Asks {
    fun link(): String = JSONObject().put("type", "link").toString()

    fun refresh(): String = JSONObject().put("type", "refresh").toString()

    fun select(device: String): String = JSONObject().put("type", "select").put("device", device).toString()

    fun open(device: String, agent: Int?): String = JSONObject().put("type", "open").put("device", device).put("agent", agent ?: JSONObject.NULL).toString()

    fun conversation(device: String, agent: Int): String = JSONObject().put("type", "conversation").put("device", device).put("agent", agent).toString()

    fun answer(id: String, device: String, decision: Int, allow: Boolean): String =
        act("answer", id, device).put("decision", decision).put("allow", allow).toString()

    fun runBot(id: String, device: String, bot: Int): String = act("runBot", id, device).put("bot", bot).toString()

    fun say(id: String, device: String, agent: WatchAgent, text: String): String =
        act("say", id, device).put("agent", agent.id).put("session", agent.session).put("text", text).toString()

    fun tellOcto(id: String, device: String, text: String): String = act("tellOcto", id, device).put("text", text).toString()

    fun focus(id: String, device: String, until: Long?): String = act("focus", id, device).put("until", until ?: JSONObject.NULL).toString()

    fun quiet(id: String, device: String, kind: AlertKind, quiet: Boolean): String =
        act("quiet", id, device).put("kind", kind.key).put("quiet", quiet).toString()

    private fun act(type: String, id: String, device: String): JSONObject = JSONObject().put("type", type).put("id", id).put("device", device)
}
