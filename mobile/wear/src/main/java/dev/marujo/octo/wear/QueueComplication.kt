package dev.marujo.octo.wear

import android.app.PendingIntent
import android.content.Intent
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService

class QueueComplication : SuspendingComplicationDataSourceService() {
    override fun getPreviewData(type: ComplicationType): ComplicationData? = data(type, PREVIEW)

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? = data(request.complicationType, Wrist.load(this))

    private fun data(type: ComplicationType, glance: Glance): ComplicationData? {
        val description = plain(glance.line)
        val tap = PendingIntent.getActivity(
            this,
            0,
            Intent(this, WristActivity::class.java).putExtra(WristActivity.OPEN, WristActivity.QUEUE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return when (type) {
            ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(plain(glance.count), description).setTitle(plain(TITLE)).setTapAction(tap).build()
            ComplicationType.LONG_TEXT -> LongTextComplicationData.Builder(plain(glance.line), description).setTapAction(tap).build()
            ComplicationType.RANGED_VALUE -> RangedValueComplicationData.Builder(glance.working.toFloat(), 0f, glance.agents.coerceAtLeast(1).toFloat(), description)
                .setText(plain(glance.count))
                .setTitle(plain(TITLE))
                .setTapAction(tap)
                .build()
            else -> null
        }
    }

    private fun data(type: ComplicationType, snapshot: WatchSnapshot): ComplicationData? = data(type, Glance.of(snapshot))

    private fun plain(text: String) = PlainComplicationText.Builder(text).build()

    companion object {
        private const val TITLE = "Octo"
        private val PREVIEW = Glance(1, 2, 3, "1", "Octo · 1 request")
    }
}

data class Glance(val needs: Int, val working: Int, val agents: Int, val count: String, val line: String) {
    companion object {
        fun of(snapshot: WatchSnapshot): Glance =
            Glance(snapshot.requests.size, snapshot.counts.working, snapshot.counts.agents, if (snapshot.linked) "${snapshot.requests.size}" else "–", Words.glance(snapshot))
    }
}
