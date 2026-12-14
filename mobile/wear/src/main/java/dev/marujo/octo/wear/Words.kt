package dev.marujo.octo.wear

import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

object Words {
    private const val MINUTE = 60_000L
    private const val HOUR = 60 * MINUTE
    private const val MICRO = 1_000_000.0

    fun ago(millis: Long?, now: Long): String {
        if (millis == null) return ""
        val elapsed = max(0L, now - millis)
        if (elapsed < MINUTE) return "just now"
        val minutes = elapsed / MINUTE
        if (minutes < 60) return if (minutes == 1L) "1 min ago" else "$minutes min ago"
        val hours = minutes / 60
        return if (hours == 1L) "1 h ago" else "$hours h ago"
    }

    fun clock(millis: Long, zone: ZoneId = ZoneId.systemDefault()): String =
        DateTimeFormatter.ofPattern("HH:mm").format(Instant.ofEpochMilli(millis).atZone(zone))

    fun next(millis: Long?, now: Long, zone: ZoneId = ZoneId.systemDefault()): String {
        if (millis == null) return "Manual"
        val day = Instant.ofEpochMilli(millis).atZone(zone).toLocalDate()
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val time = clock(millis, zone)
        return when (day) {
            today -> "At $time"
            today.plusDays(1) -> "Tomorrow, $time"
            else -> DateTimeFormatter.ofPattern("EEE HH:mm", Locale.ENGLISH).format(Instant.ofEpochMilli(millis).atZone(zone))
        }
    }

    fun duration(millis: Long?): String {
        if (millis == null) return ""
        val seconds = millis / 1000
        return if (seconds < 60) "$seconds s" else "${seconds / 60} min ${seconds % 60} s"
    }

    fun renews(millis: Long?, now: Long): String {
        if (millis == null) return "No reset time"
        val left = max(0L, millis - now)
        if (left < HOUR) return "Renews in ${max(1L, left / MINUTE)} min"
        return "Renews in ${(left.toDouble() / HOUR).roundToInt()} h"
    }

    fun money(micro: Long): String {
        val format = NumberFormat.getCurrencyInstance(Locale.US)
        format.currency = Currency.getInstance("USD")
        return format.format(micro / MICRO)
    }

    fun range(from: String, to: String): String {
        val format = DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH)
        return try {
            "${format.format(LocalDate.parse(from))} – ${format.format(LocalDate.parse(to))}"
        } catch (error: java.time.format.DateTimeParseException) {
            "$from – $to"
        }
    }

    fun requests(count: Int): String = if (count == 1) "1 request" else "$count requests"

    fun state(agent: WatchAgent): String = when (agent.state) {
        "needs" -> "Waiting for you"
        "working" -> agent.doing.ifEmpty { "Working" }
        "done" -> "Done"
        "lost" -> "Ended"
        else -> "Idle"
    }

    fun agentLine(agent: WatchAgent): String = if (agent.project.isEmpty()) state(agent) else "${state(agent)} · ${agent.project}"

    fun botLine(bot: WatchBot, now: Long): String = when (bot.state) {
        "needs" -> "Waiting for you"
        "running" -> "Running"
        "paused" -> "Paused"
        else -> next(bot.next, now)
    }

    fun glance(snapshot: WatchSnapshot): String = when {
        !snapshot.linked -> "Octo · Not linked"
        snapshot.requests.isNotEmpty() -> "Octo · ${requests(snapshot.requests.size)}"
        snapshot.counts.working > 0 -> "Octo · ${snapshot.counts.working} working"
        else -> "Octo · All clear"
    }

    fun device(device: WatchDevice, chosen: Boolean): String = when (device.phase) {
        WatchSnapshot.LIVE -> if (chosen) "Connected" else "Available"
        "connecting" -> "Connecting"
        else -> "Offline"
    }
}
