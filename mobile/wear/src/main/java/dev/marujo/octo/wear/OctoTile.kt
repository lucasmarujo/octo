package dev.marujo.octo.wear

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

class OctoTile : TileService() {
    override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
        val snapshot = Wrist.load(this)
        val tile = TileBuilders.Tile.Builder()
            .setResourcesVersion(RESOURCES)
            .setFreshnessIntervalMillis(FRESH_MS)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(layout(snapshot)))
            .build()
        return Futures.immediateFuture(tile)
    }

    override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        Futures.immediateFuture(ResourceBuilders.Resources.Builder().setVersion(RESOURCES).build())

    private fun layout(snapshot: WatchSnapshot): LayoutElementBuilders.LayoutElement {
        val lines = TileLines.of(snapshot)
        val column = LayoutElementBuilders.Column.Builder()
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
            .addContent(text(lines.title, ACCENT, 18f, true))
            .addContent(spacer(6f))
            .addContent(text(lines.first, if (lines.waiting) WAITING else MUTED, 14f, false))
            .addContent(text(lines.second, MUTED, 14f, false))
            .addContent(spacer(10f))
            .addContent(button(lines.action))
            .build()
        return LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.expand())
            .setHeight(DimensionBuilders.expand())
            .addContent(column)
            .build()
    }

    private fun button(label: String): LayoutElementBuilders.LayoutElement {
        val open = ActionBuilders.LaunchAction.Builder()
            .setAndroidActivity(
                ActionBuilders.AndroidActivity.Builder()
                    .setPackageName(packageName)
                    .setClassName(WristActivity::class.java.name)
                    .addKeyToExtraMapping(WristActivity.OPEN, ActionBuilders.AndroidStringExtra.Builder().setValue(WristActivity.QUEUE).build())
                    .build(),
            )
            .build()
        val modifiers = ModifiersBuilders.Modifiers.Builder()
            .setClickable(ModifiersBuilders.Clickable.Builder().setId(QUEUE_ID).setOnClick(open).build())
            .setBackground(ModifiersBuilders.Background.Builder().setColor(ColorBuilders.argb(ACCENT)).setCorner(ModifiersBuilders.Corner.Builder().setRadius(DimensionBuilders.dp(24f)).build()).build())
            .setPadding(ModifiersBuilders.Padding.Builder().setAll(DimensionBuilders.dp(10f)).build())
            .build()
        return LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.dp(140f))
            .setModifiers(modifiers)
            .addContent(text(label, INK, 14f, true))
            .build()
    }

    private fun text(value: String, color: Int, size: Float, bold: Boolean): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Text.Builder()
            .setText(value)
            .setMaxLines(1)
            .setFontStyle(
                LayoutElementBuilders.FontStyle.Builder()
                    .setColor(ColorBuilders.argb(color))
                    .setSize(DimensionBuilders.sp(size))
                    .setWeight(if (bold) LayoutElementBuilders.FONT_WEIGHT_BOLD else LayoutElementBuilders.FONT_WEIGHT_NORMAL)
                    .build(),
            )
            .build()

    private fun spacer(height: Float): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(height)).build()

    companion object {
        private const val RESOURCES = "1"
        private const val QUEUE_ID = "queue"
        private const val FRESH_MS = 15 * 60 * 1000L
        private const val ACCENT = 0xFF35FDDC.toInt()
        private const val WAITING = 0xFFF0D65A.toInt()
        private const val MUTED = 0xFFADADB8.toInt()
        private const val INK = 0xFF071913.toInt()
    }
}

data class TileLines(val title: String, val first: String, val second: String, val action: String, val waiting: Boolean) {
    companion object {
        fun of(snapshot: WatchSnapshot): TileLines {
            if (!snapshot.linked) return TileLines("Octo", "Not linked", "Open Octo on your phone", "Link", false)
            if (!snapshot.live) return TileLines("Octo", "No connection", snapshot.current?.name ?: "", "Open", false)
            val needs = snapshot.requests.size
            val working = snapshot.counts.working
            return TileLines(
                "Octo",
                if (needs == 1) "1 request pending" else "$needs requests pending",
                if (working == 1) "1 agent working" else "$working agents working",
                "Open queue",
                needs > 0,
            )
        }
    }
}
