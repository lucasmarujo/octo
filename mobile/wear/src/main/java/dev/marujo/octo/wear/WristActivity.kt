package dev.marujo.octo.wear

import android.app.KeyguardManager
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import androidx.wear.input.RemoteInputIntentHelper
import androidx.navigation.NavHostController

class WristActivity : ComponentActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        Wrist.load(this)
        Wrist.pull(this)
        setContent { MaterialTheme { Octo(intent.getStringExtra(OPEN)) } }
    }

    companion object {
        const val OPEN = "open"
        const val QUEUE = "queue"
        const val HIDE = "hidePreviews"
        const val PREFS = "wrist"
    }
}

private object Routes {
    const val HOME = "home"
    const val QUEUE = "queue"
    const val REQUEST = "request/{key}"
    const val AGENT = "agent/{id}"
    const val CONVERSATION = "conversation/{id}"
    const val BOTS = "bots"
    const val BOT = "bot/{id}"
    const val USAGE = "usage"
    const val SPEND = "spend"
    const val SETTINGS = "settings"
    const val FOCUS = "focus"
    const val ALERTS = "alerts"
    const val PRIVACY = "privacy"
    const val COMPUTERS = "computers"
}

private val FOCUS_HOURS = listOf(1, 2, 4)
private const val HOUR_MS = 3_600_000L
private const val SPOKEN = "spoken"

@Composable
private fun Octo(open: String?) {
    val snapshot by Wrist.snapshot.collectAsState()
    val nav = rememberSwipeDismissableNavController()
    LaunchedEffect(open) { if (open == WristActivity.QUEUE && snapshot.linked) nav.navigate(Routes.QUEUE) }
    if (!snapshot.linked) {
        Link()
        return
    }
    SwipeDismissableNavHost(navController = nav, startDestination = Routes.HOME) {
        composable(Routes.HOME) { Home(nav) }
        composable(Routes.QUEUE) { Queue(nav) }
        composable(Routes.REQUEST) { Request(nav, it.arguments?.getString("key").orEmpty()) }
        composable(Routes.AGENT) { Agent(nav, it.arguments?.getString("id")?.toIntOrNull() ?: -1) }
        composable(Routes.CONVERSATION) { Conversation(it.arguments?.getString("id")?.toIntOrNull() ?: -1) }
        composable(Routes.BOTS) { Bots(nav) }
        composable(Routes.BOT) { Bot(it.arguments?.getString("id")?.toIntOrNull() ?: -1) }
        composable(Routes.USAGE) { Usage(nav) }
        composable(Routes.SPEND) { Spend() }
        composable(Routes.SETTINGS) { Settings(nav) }
        composable(Routes.FOCUS) { Focus() }
        composable(Routes.ALERTS) { Alerts() }
        composable(Routes.PRIVACY) { Privacy() }
        composable(Routes.COMPUTERS) { Computers() }
    }
}

@Composable
private fun Screen(content: ScalingLazyListScope.() -> Unit) {
    ScalingLazyColumn(
        modifier = Modifier.fillMaxWidth().background(androidx.compose.ui.graphics.Color.Black),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        content = content,
    )
}

@Composable
private fun hidden(): Boolean {
    val context = LocalContext.current
    val hide = context.getSharedPreferences(WristActivity.PREFS, Context.MODE_PRIVATE).getBoolean(WristActivity.HIDE, true)
    return hide && context.getSystemService(KeyguardManager::class.java).isKeyguardLocked
}

@Composable
private fun Link() {
    val context = LocalContext.current
    val linking by Wrist.linking.collectAsState()
    Screen {
        item { Notice("⌁", Palette.accent, "Connect to Octo", listOf("Open Octo on your phone", "and confirm the link.")) }
        item { Pill(if (linking) "Waiting for your phone" else "Link", enabled = !linking) { Wrist.link(context) } }
    }
}

@Composable
private fun Home(nav: NavHostController) {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val synced = snapshot.at
    val secret = hidden()
    var told by remember { mutableStateOf<String?>(null) }
    val outcomes by Wrist.outcomes.collectAsState()
    val dictate = dictation { text -> told = Wrist.tellOcto(context, text) }
    Screen {
        item { Title(snapshot.current?.name ?: "Octo") }
        if (!snapshot.live) {
            item { Notice("!", Palette.lost, "No connection", listOf("Last sync", Words.ago(synced.takeIf { it > 0 }, System.currentTimeMillis()))) }
            item { Pill("Reconnect") { Wrist.refresh(context) } }
        } else {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Counter(snapshot.counts.agents, "Agents", if (snapshot.counts.agents == 0) 0f else snapshot.counts.working.toFloat() / snapshot.counts.agents, Palette.accent)
                    Counter(snapshot.counts.bots, "Bots", if (snapshot.counts.bots == 0) 0f else 1f, Palette.terminal)
                }
            }
            item {
                Pill(if (snapshot.requests.isEmpty()) "Open queue" else "${snapshot.requests.size} to review  ›") { nav.navigate(Routes.QUEUE) }
            }
        }
        items(snapshot.agents.size) { index ->
            val agent = snapshot.agents[index]
            Entry(if (secret) Words.state(agent) else agent.name, if (secret) "" else Words.agentLine(agent), Palette.agent(agent.state), { KindMark(agent.kind, Palette.agent(agent.state)) }) {
                nav.navigate("agent/${agent.id}")
            }
        }
        item { Line("Shortcuts") }
        item {
            Entry("My bots", if (snapshot.counts.bots == 1) "1 bot" else "${snapshot.counts.bots} bots", Palette.muted, { Text("⚙", color = Palette.terminal) }) { nav.navigate(Routes.BOTS) }
        }
        item {
            Entry("Usage and spend", snapshot.spend?.let { Words.money(it.total) } ?: "Plan usage", Palette.muted, {
                Ring(((snapshot.usage.firstOrNull()?.used ?: 0.0) / 100).toFloat(), Palette.accent, 22.dp, 3.dp)
            }) { nav.navigate(Routes.USAGE) }
        }
        snapshot.octo?.takeIf { it.enabled }?.let { octo ->
            item {
                val line = when (val outcome = told?.let { outcomes[it] }) {
                    Outcome.Waiting -> "Sending"
                    Outcome.Sent -> "Sent to Octo"
                    is Outcome.Failed -> outcome.problem
                    null -> "Dictate a message"
                }
                Entry("Tell Octo", line, Palette.muted, { Text("●", color = Palette.accent) }) { if (snapshot.live && !octo.thinking) dictate("Tell Octo") }
            }
        }
        item { Entry("Settings", "Focus and alerts", Palette.muted, { Text("≡", color = Palette.muted) }) { nav.navigate(Routes.SETTINGS) } }
    }
}

@Composable
private fun Counter(value: Int, label: String, fill: Float, color: androidx.compose.ui.graphics.Color) {
    androidx.compose.foundation.layout.Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Ring(fill, color, 48.dp, 5.dp) { Big("$value") }
        Line(label, size = 12)
    }
}

@Composable
private fun dictation(onText: (String) -> Unit): (String) -> Unit {
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val text = result.data?.let { RemoteInput.getResultsFromIntent(it) }?.getCharSequence(SPOKEN)?.toString()?.trim().orEmpty()
        if (text.isNotEmpty()) onText(text)
    }
    return { label ->
        val intent: Intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(RemoteInput.Builder(SPOKEN).setLabel(label).build()))
        launcher.launch(intent)
    }
}

@Composable
private fun Queue(nav: NavHostController) {
    val snapshot by Wrist.snapshot.collectAsState()
    val secret = hidden()
    Screen {
        item { Title("Queue") }
        if (snapshot.requests.isEmpty()) {
            item { Notice("✓", Palette.done, "Queue clear", listOf("No requests", "waiting for you.")) }
            item { Pill("Home", primary = false) { nav.popBackStack(Routes.HOME, false) } }
        }
        items(snapshot.requests.size) { index ->
            val request = snapshot.requests[index]
            val line = if (request.onWatch) "${Words.ago(request.since, System.currentTimeMillis())} · ${request.project}" else request.note
            Entry(if (secret) "Request" else request.name, line, Palette.waiting, { KindMark(request.agentKind, Palette.waiting) }) { nav.navigate("request/${request.key}") }
        }
    }
}

@Composable
private fun Request(nav: NavHostController, key: String) {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val outcomes by Wrist.outcomes.collectAsState()
    var kept by remember { mutableStateOf<WatchRequest?>(null) }
    var sent by rememberSaveable { mutableStateOf<String?>(null) }
    var allowed by rememberSaveable { mutableStateOf(true) }
    val request = snapshot.requests.firstOrNull { it.key == key } ?: kept
    val secret = hidden()
    Screen {
        val decision = request?.decision
        when {
            request == null -> item { Notice("✓", Palette.done, "Already answered", listOf("This request is no longer waiting.")) }
            sent != null -> when (val outcome = outcomes[sent]) {
                Outcome.Sent -> {
                    item { Notice("✓", if (allowed) Palette.done else Palette.deny, if (allowed) "Allowed" else "Denied", listOf(if (allowed) "${request.name} resumed the session." else "${request.name} was told no.")) }
                    request.agent?.let { agent -> item { Pill("View session", primary = false) { nav.navigate("agent/$agent") } } }
                }
                is Outcome.Failed -> {
                    item { Notice("!", Palette.lost, "Not sent", listOf(outcome.problem)) }
                    item { Pill("Back to request", primary = false) { sent = null } }
                }
                else -> item { CircularProgressIndicator() }
            }
            request.onWatch && decision != null -> {
                item { Title("Permission", Palette.waiting) }
                item { Big(if (secret) "Permission needed" else request.question) }
                if (request.detail.isNotEmpty() && !secret) item { Line(request.detail) }
                item { Line("${request.name} · ${Words.ago(request.since, System.currentTimeMillis())}") }
                item {
                    Pill("Allow once", enabled = snapshot.live) {
                        kept = request
                        allowed = true
                        sent = Wrist.answer(context, decision, true)
                    }
                }
                item {
                    Pill("Deny", primary = false, tint = Palette.deny, enabled = snapshot.live) {
                        kept = request
                        allowed = false
                        sent = Wrist.answer(context, decision, false)
                    }
                }
            }
            else -> {
                item { Notice("!", Palette.waiting, if (secret) "Request" else request.name, listOf(request.note)) }
                item { Pill("Open on phone") { Wrist.open(context, request.agent) } }
            }
        }
    }
}

@Composable
private fun Agent(nav: NavHostController, id: Int) {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val agent = snapshot.agents.firstOrNull { it.id == id }
    val secret = hidden()
    Screen {
        if (agent == null) {
            item { Notice("×", Palette.muted, "Session ended", listOf("This agent is no longer running.")) }
            return@Screen
        }
        item { Title(if (secret) "Agent" else agent.name) }
        if (!secret) item { Line(listOf(agent.project, snapshot.current?.name.orEmpty()).filter { it.isNotEmpty() }.joinToString(" / ")) }
        item { Big(if (secret) Words.state(agent).takeIf { agent.state != "working" } ?: "Working" else Words.state(agent), Palette.agent(agent.state)) }
        val since = agent.since
        if (since != null && (agent.state == "needs" || agent.state == "working")) item { Big(Words.duration(System.currentTimeMillis() - since), size = 26) }
        snapshot.requests.firstOrNull { it.agent == agent.id }?.let { request -> item { Pill("View request") { nav.navigate("request/${request.key}") } } }
        if (agent.talks) item { Pill("Conversation", primary = false) { nav.navigate("conversation/${agent.id}") } }
        item { Pill("Open on phone", primary = false) { Wrist.open(context, agent.id) } }
    }
}

@Composable
private fun Conversation(id: Int) {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val said by Wrist.said.collectAsState()
    val outcomes by Wrist.outcomes.collectAsState()
    var draft by rememberSaveable { mutableStateOf("") }
    var sent by rememberSaveable { mutableStateOf<String?>(null) }
    val agent = snapshot.agents.firstOrNull { it.id == id }
    val dictate = dictation { draft = it }
    LaunchedEffect(id) { Wrist.conversation(context, id) }
    Screen {
        if (agent == null) {
            item { Notice("×", Palette.muted, "Session ended", listOf("Pick the agent again.")) }
            return@Screen
        }
        item { Title(agent.name) }
        val current = sent
        when {
            current != null -> when (val outcome = outcomes[current]) {
                Outcome.Sent -> {
                    item { Notice("✓", Palette.done, "Message sent", listOf(listOf(agent.name, agent.project).filter { it.isNotEmpty() }.joinToString(" · "))) }
                    item {
                        Pill("View conversation", primary = false) {
                            draft = ""
                            sent = null
                            Wrist.conversation(context, id)
                        }
                    }
                }
                is Outcome.Failed -> {
                    item { Notice("!", Palette.lost, "Sending failed", listOf("Draft saved", outcome.problem)) }
                    item { Pill("Try again") { sent = null } }
                }
                else -> item { CircularProgressIndicator() }
            }
            draft.isNotEmpty() -> {
                item { Line("To ${agent.name}") }
                item { Big(draft) }
                item { Pill("Send", enabled = snapshot.live) { sent = Wrist.say(context, agent, draft) } }
                item { Pill("Dictate again", primary = false) { dictate("Dictate again") } }
            }
            else -> {
                item {
                    Box(Modifier.fillMaxWidth().background(Palette.card, RoundedCornerShape(16.dp)).padding(12.dp)) {
                        if (said.containsKey(id)) Text(said[id] ?: "Nothing new from ${agent.name}.", color = Palette.text) else CircularProgressIndicator()
                    }
                }
                item { Pill("Dictate reply") { dictate("Dictate reply") } }
            }
        }
    }
}

@Composable
private fun Bots(nav: NavHostController) {
    val snapshot by Wrist.snapshot.collectAsState()
    Screen {
        item { Title("My bots") }
        if (snapshot.bots.isEmpty()) item { Line("No bots on this computer") }
        items(snapshot.bots.size) { index ->
            val bot = snapshot.bots[index]
            Entry(bot.name, Words.botLine(bot, System.currentTimeMillis()), Palette.bot(bot.state), { Text("⚙", color = Palette.css(bot.color)) }) { nav.navigate("bot/${bot.id}") }
        }
    }
}

@Composable
private fun Bot(id: Int) {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val outcomes by Wrist.outcomes.collectAsState()
    var confirming by rememberSaveable { mutableStateOf(false) }
    var sent by rememberSaveable { mutableStateOf<String?>(null) }
    val bot = snapshot.bots.firstOrNull { it.id == id }
    Screen {
        if (bot == null) {
            item { Notice("×", Palette.muted, "Bot removed", listOf("This bot no longer exists.")) }
            return@Screen
        }
        item { Title(bot.name) }
        if (confirming) {
            item { Big("Run it now?") }
            item { Line(listOf(snapshot.current?.name.orEmpty(), bot.project).filter { it.isNotEmpty() }.joinToString(" · ")) }
            item {
                Pill("Confirm", enabled = snapshot.live) {
                    sent = Wrist.runBot(context, bot.id)
                    confirming = false
                }
            }
            item { Pill("Cancel", primary = false) { confirming = false } }
            return@Screen
        }
        val last = bot.last
        if (last != null) {
            item { Ring(if (last.result == "running") 0.5f else 1f, Palette.run(last.result), 52.dp, 5.dp) { Text(symbol(last.result), color = Palette.run(last.result)) } }
            item { Line("Last run") }
            item { Big(last.text.ifEmpty { result(last.result) }, size = 15) }
            item { Line(listOf(Words.duration(last.duration), Words.ago(last.at, System.currentTimeMillis())).filter { it.isNotEmpty() }.joinToString(" · ")) }
        } else {
            item { Line("Never ran") }
        }
        val outcome = sent?.let { outcomes[it] }
        when {
            outcome == Outcome.Waiting -> item { Pill("Starting", primary = false, enabled = false) {} }
            outcome is Outcome.Failed -> {
                item { Line(outcome.problem, Palette.lost) }
                item { Pill("Try again", enabled = snapshot.live) { confirming = true } }
            }
            bot.state == "needs" -> {
                item { Line("Check its work before it continues.", Palette.waiting) }
                item { Pill("Open on phone") { Wrist.open(context, null) } }
            }
            bot.state == "running" || outcome == Outcome.Sent -> item { Pill("Running", primary = false, enabled = false) {} }
            else -> item { Pill("Run now", enabled = snapshot.live) { confirming = true } }
        }
    }
}

private fun symbol(result: String): String = when (result) {
    "passed", "done" -> "✓"
    "failed" -> "×"
    "running" -> "…"
    else -> "–"
}

private fun result(result: String): String = when (result) {
    "passed" -> "Everything passed"
    "done" -> "Done"
    "failed" -> "Failed"
    "running" -> "Running"
    else -> "Skipped"
}

@Composable
private fun Usage(nav: NavHostController) {
    val snapshot by Wrist.snapshot.collectAsState()
    Screen {
        item { Title("Plan usage") }
        if (snapshot.usage.isEmpty()) item { Line("No plan usage yet") }
        items(snapshot.usage.size) { index ->
            val usage = snapshot.usage[index]
            Entry("${usage.name} · ${usage.used.toInt()}%", Words.renews(usage.resetsAt, System.currentTimeMillis()), Palette.muted, {
                Ring((usage.used / 100).toFloat(), if (usage.used >= 90) Palette.lost else Palette.accent, 22.dp, 3.dp)
            }) {}
        }
        snapshot.usage.firstOrNull()?.let { item { Line("${it.window} window") } }
        if (snapshot.spend != null) item { Pill("Spend", primary = false) { nav.navigate(Routes.SPEND) } }
    }
}

@Composable
private fun Spend() {
    val snapshot by Wrist.snapshot.collectAsState()
    val spend = snapshot.spend
    Screen {
        item { Title("Spend") }
        if (spend == null) {
            item { Line("No spend yet") }
            return@Screen
        }
        val top = maxOf(spend.days.maxOrNull() ?: 0L, 1L)
        item { Big(Words.money(spend.total), size = 26) }
        item { Line("Last 7 days") }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Bottom, modifier = Modifier.height(56.dp)) {
                spend.days.forEach { day ->
                    Box(Modifier.width(10.dp).height((54f * day / top).coerceAtLeast(4f).dp).background(Palette.accent, RoundedCornerShape(4.dp)))
                }
            }
        }
        item { Line(Words.range(spend.from, spend.to)) }
    }
}

@Composable
private fun Settings(nav: NavHostController) {
    val snapshot by Wrist.snapshot.collectAsState()
    Screen {
        item { Title("Settings") }
        item {
            Entry("Focus", snapshot.focusUntil?.takeIf { snapshot.focused }?.let { "Until ${Words.clock(it)}" } ?: "Off", if (snapshot.focused) Palette.accent else Palette.muted, { Text("☾", color = Palette.terminal) }) {
                nav.navigate(Routes.FOCUS)
            }
        }
        item { Entry("Alerts", if (snapshot.quiet.isEmpty()) "All vibrate" else "${snapshot.quiet.size} silent", Palette.muted, { Text("!", color = Palette.waiting) }) { nav.navigate(Routes.ALERTS) } }
        item { Entry("Privacy", "Previews", Palette.muted, { Text("◌", color = Palette.muted) }) { nav.navigate(Routes.PRIVACY) } }
        item { Entry("Computer", snapshot.current?.name ?: "None", Palette.muted, { Text("▭", color = Palette.accent) }) { nav.navigate(Routes.COMPUTERS) } }
    }
}

@Composable
private fun Focus() {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val outcomes by Wrist.outcomes.collectAsState()
    var sent by rememberSaveable { mutableStateOf<String?>(null) }
    val busy = !snapshot.live || sent?.let { outcomes[it] } == Outcome.Waiting
    Screen {
        item { Title("Focus") }
        val until = snapshot.focusUntil
        if (snapshot.focused && until != null) {
            item { Ring(1f, Palette.terminal, 52.dp, 5.dp) { Text("☾", color = Palette.terminal) } }
            item { Big(Words.clock(until), size = 28) }
            item { Line("Requests still reach you.") }
            item { Pill("End", enabled = !busy) { sent = Wrist.focus(context, null) } }
        } else {
            item { Line("Fewer alerts on your wrist. Requests still reach you.") }
            FOCUS_HOURS.forEach { hours ->
                item { Pill("For $hours h", primary = hours == FOCUS_HOURS.first(), enabled = !busy) { sent = Wrist.focus(context, System.currentTimeMillis() + hours * HOUR_MS) } }
            }
        }
        (sent?.let { outcomes[it] } as? Outcome.Failed)?.let { item { Line(it.problem, Palette.lost) } }
    }
}

@Composable
private fun Alerts() {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    val outcomes by Wrist.outcomes.collectAsState()
    var sent by rememberSaveable { mutableStateOf<String?>(null) }
    val busy = !snapshot.live || sent?.let { outcomes[it] } == Outcome.Waiting
    Screen {
        item { Title("Alerts") }
        AlertKind.entries.forEach { kind ->
            val quiet = snapshot.quiet.contains(kind.key)
            item {
                Entry(kind.title, if (quiet) "Silent" else "Vibrate", if (quiet) Palette.muted else Palette.accent, { Ring(if (quiet) 0f else 1f, Palette.accent, 22.dp, 3.dp) }) {
                    if (!busy) sent = Wrist.quiet(context, kind, !quiet)
                }
            }
        }
        (sent?.let { outcomes[it] } as? Outcome.Failed)?.let { item { Line(it.problem, Palette.lost) } }
    }
}

@Composable
private fun Privacy() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(WristActivity.PREFS, Context.MODE_PRIVATE) }
    var hide by remember { mutableStateOf(prefs.getBoolean(WristActivity.HIDE, true)) }
    Screen {
        item { Title("Privacy") }
        item { Big("Hide previews") }
        item { Line("Show only the state when locked.") }
        item {
            Pill(if (hide) "✓  On" else "Off", primary = hide) {
                hide = !hide
                prefs.edit().putBoolean(WristActivity.HIDE, hide).apply()
            }
        }
    }
}

@Composable
private fun Computers() {
    val context = LocalContext.current
    val snapshot by Wrist.snapshot.collectAsState()
    Screen {
        item { Title("Computer") }
        items(snapshot.devices.size) { index ->
            val device = snapshot.devices[index]
            val chosen = device.id == snapshot.device
            val color = if (device.phase == WatchSnapshot.LIVE) Palette.accent else Palette.muted
            Entry(device.name, Words.device(device, chosen), color, { Ring(if (chosen) 1f else 0.35f, color, 22.dp, 3.dp) }) { Wrist.select(context, device.id) }
        }
        item { Line(if (snapshot.devices.size == 1) "1 device" else "${snapshot.devices.size} devices") }
    }
}
