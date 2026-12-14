package dev.marujo.octo.wear

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.Text

object Palette {
    val card = Color(0xFF1E1E21)
    val text = Color(0xFFF8F8FB)
    val muted = Color(0xFFADADB8)
    val accent = Color(0xFF35FDDC)
    val accentInk = Color(0xFF071913)
    val waiting = Color(0xFFF0D65A)
    val done = Color(0xFF50D782)
    val lost = Color(0xFFFF6673)
    val deny = Color(0xFFFF8792)
    val terminal = Color(0xFFB4ACFF)
    val track = Color(0xFF2C2C31)

    fun agent(state: String): Color = when (state) {
        "needs" -> waiting
        "working" -> accent
        "done" -> done
        "lost" -> lost
        else -> muted
    }

    fun bot(state: String): Color = when (state) {
        "needs" -> waiting
        "running" -> accent
        else -> muted
    }

    fun run(result: String): Color = when (result) {
        "passed", "done" -> done
        "failed" -> lost
        "running" -> accent
        else -> muted
    }

    fun css(color: String): Color = color.removePrefix("#").toLongOrNull(16)?.let { Color(0xFF000000 or it) } ?: muted
}

@Composable
fun Ring(value: Float, color: Color, size: Dp, width: Dp = 4.dp, content: @Composable () -> Unit = {}) {
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(size)) {
            val stroke = width.toPx()
            val box = Size(this.size.width - stroke, this.size.height - stroke)
            val corner = Offset(stroke / 2, stroke / 2)
            drawArc(Palette.track, 0f, 360f, false, corner, box, style = Stroke(stroke))
            drawArc(color, -90f, 360f * value.coerceIn(0f, 1f), false, corner, box, style = Stroke(stroke, cap = StrokeCap.Round))
        }
        content()
    }
}

@Composable
fun Title(text: String, color: Color = Palette.accent) {
    Text(text, color = color, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
}

@Composable
fun Line(text: String, color: Color = Palette.muted, size: Int = 13) {
    Text(text, color = color, fontSize = size.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
}

@Composable
fun Big(text: String, color: Color = Palette.text, size: Int = 18) {
    Text(text, color = color, fontSize = size.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
}

@Composable
fun Pill(title: String, primary: Boolean = true, tint: Color? = null, enabled: Boolean = true, onClick: () -> Unit) {
    Chip(
        onClick = onClick,
        enabled = enabled,
        label = { Text(title, color = tint ?: if (primary) Palette.accentInk else Palette.text, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) },
        colors = ChipDefaults.chipColors(backgroundColor = if (primary) Palette.accent else Palette.card),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
fun Entry(title: String, line: String, tint: Color, icon: @Composable () -> Unit, onClick: () -> Unit) {
    Chip(
        onClick = onClick,
        label = { Text(title, color = Palette.text, fontWeight = FontWeight.SemiBold, maxLines = 1) },
        secondaryLabel = { Text(line, color = tint, maxLines = 1) },
        icon = { Box(Modifier.size(26.dp), contentAlignment = Alignment.Center) { icon() } },
        colors = ChipDefaults.chipColors(backgroundColor = Palette.card),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
fun Notice(symbol: String, color: Color, title: String, lines: List<String>) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxWidth()) {
        Ring(1f, color, 44.dp, 3.dp) { Text(symbol, color = color, fontSize = 20.sp, fontWeight = FontWeight.Bold) }
        Big(title)
        lines.filter { it.isNotEmpty() }.forEach { Line(it) }
    }
}

@Composable
fun KindMark(kind: String, color: Color) {
    if (kind == "terminal") {
        Text("›_", color = Palette.terminal, fontWeight = FontWeight.SemiBold)
    } else {
        Ring(1f, color, 24.dp, 2.dp) { Text(kind.take(1).uppercase(), color = Palette.text, fontSize = 11.sp) }
    }
}
