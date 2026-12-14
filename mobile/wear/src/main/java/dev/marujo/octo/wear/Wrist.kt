package dev.marujo.octo.wear

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

sealed interface Outcome {
    data object Waiting : Outcome
    data object Sent : Outcome
    data class Failed(val problem: String) : Outcome
}

object Wrist {
    const val SNAPSHOT_PATH = "/octo/snapshot"
    const val NEWS_PATH = "/octo/news"
    const val ASK_PATH = "/octo/ask"
    const val TEXT = "text"
    private const val STORE = "octo"
    private const val SAVED = "snapshot"
    private const val REPLY_TIMEOUT_MS = 20_000L
    private const val NO_PHONE = "Your phone is not connected."
    private const val NO_ANSWER = "Your phone did not answer."

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val state = MutableStateFlow(WatchSnapshot.EMPTY)
    private val results = MutableStateFlow<Map<String, Outcome>>(emptyMap())
    private val conversations = MutableStateFlow<Map<Int, String?>>(emptyMap())
    private val waitingLink = MutableStateFlow(false)
    private var loaded = false

    val snapshot: StateFlow<WatchSnapshot> = state.asStateFlow()
    val outcomes: StateFlow<Map<String, Outcome>> = results.asStateFlow()
    val said: StateFlow<Map<Int, String?>> = conversations.asStateFlow()
    val linking: StateFlow<Boolean> = waitingLink.asStateFlow()

    fun load(context: Context): WatchSnapshot {
        if (!loaded) {
            loaded = true
            context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(SAVED, null)?.let(WatchSnapshot::parse)?.let { state.value = it }
        }
        return state.value
    }

    fun accept(context: Context, text: String) {
        val next = WatchSnapshot.parse(text) ?: return
        load(context)
        if (next.at < state.value.at) return
        val before = face(state.value)
        state.value = next
        if (next.linked) waitingLink.value = false
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(SAVED, text).apply()
        if (face(next) != before) surfaces(context)
    }

    fun pull(context: Context) {
        val app = context.applicationContext
        scope.launch {
            try {
                val items = Wearable.getDataClient(app).getDataItems(Uri.parse("wear://*$SNAPSHOT_PATH")).await()
                val texts = items.mapNotNull { DataMapItem.fromDataItem(it).dataMap.getString(TEXT) }
                items.release()
                texts.forEach { accept(app, it) }
            } catch (error: Exception) {
                return@launch
            }
            refresh(app)
        }
    }

    private fun face(snapshot: WatchSnapshot): List<Any> = listOf(Words.glance(snapshot), snapshot.requests.size, snapshot.counts.working, snapshot.counts.agents, snapshot.live)

    fun hear(text: String) {
        when (val news = WatchNews.parse(text)) {
            is WatchNews.Done -> results.update { it + (news.id to if (news.ok) Outcome.Sent else Outcome.Failed(news.problem ?: "Something went wrong.")) }
            is WatchNews.Conversation -> if (news.device == state.value.device) conversations.update { it + (news.agent to news.text) }
            null -> Unit
        }
    }

    fun link(context: Context) {
        waitingLink.value = true
        ask(context, Asks.link())
    }

    fun refresh(context: Context) = ask(context, Asks.refresh())

    fun select(context: Context, device: String) = ask(context, Asks.select(device))

    fun open(context: Context, agent: Int?) {
        val device = state.value.device ?: return
        ask(context, Asks.open(device, agent))
    }

    fun conversation(context: Context, agent: Int) {
        val device = state.value.device ?: return
        conversations.update { it - agent }
        ask(context, Asks.conversation(device, agent))
    }

    fun answer(context: Context, decision: Int, allow: Boolean): String? = act(context) { id, device -> Asks.answer(id, device, decision, allow) }

    fun runBot(context: Context, bot: Int): String? = act(context) { id, device -> Asks.runBot(id, device, bot) }

    fun say(context: Context, agent: WatchAgent, text: String): String? = act(context) { id, device -> Asks.say(id, device, agent, text) }

    fun tellOcto(context: Context, text: String): String? = act(context) { id, device -> Asks.tellOcto(id, device, text) }

    fun focus(context: Context, until: Long?): String? = act(context) { id, device -> Asks.focus(id, device, until) }

    fun quiet(context: Context, kind: AlertKind, quiet: Boolean): String? = act(context) { id, device -> Asks.quiet(id, device, kind, quiet) }

    private fun act(context: Context, build: (String, String) -> String): String? {
        val device = state.value.device ?: return null
        val id = UUID.randomUUID().toString()
        results.update { it + (id to Outcome.Waiting) }
        ask(context, build(id, device), id)
        scope.launch {
            delay(REPLY_TIMEOUT_MS)
            results.update { if (it[id] == Outcome.Waiting) it + (id to Outcome.Failed(NO_ANSWER)) else it }
        }
        return id
    }

    private fun ask(context: Context, text: String, id: String? = null) {
        val app = context.applicationContext
        scope.launch {
            val sent = try {
                val nodes = Wearable.getNodeClient(app).connectedNodes.await()
                val messages = Wearable.getMessageClient(app)
                nodes.forEach { messages.sendMessage(it.id, ASK_PATH, text.toByteArray(Charsets.UTF_8)).await() }
                nodes.isNotEmpty()
            } catch (error: Exception) {
                false
            }
            if (!sent && id != null) results.update { it + (id to Outcome.Failed(NO_PHONE)) }
        }
    }

    private fun surfaces(context: Context) {
        TileService.getUpdater(context).requestUpdate(OctoTile::class.java)
        ComplicationDataSourceUpdateRequester.create(context, ComponentName(context, QueueComplication::class.java)).requestUpdateAll()
    }
}
