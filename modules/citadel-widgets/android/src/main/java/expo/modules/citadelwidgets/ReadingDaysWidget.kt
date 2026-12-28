package expo.modules.citadelwidgets

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.background
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.size
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import org.json.JSONObject

/**
 * Days read: how many of the last seven days were read, and the week as
 * squares. Gold is today once read; earlier read days are the muted ink, a
 * missed day a faint square, and today still unread an outline.
 */
internal class ReadingDaysWidget : CitadelWidget("ReadingDays") {
  @Composable
  override fun Draw(props: JSONObject?) {
    val c = palette(props)
    val week = props?.optJSONArray("week")
    val days = (0 until 7).map { i -> week?.optString(i) ?: if (i == 6) "today-open" else "missed" }
    val gap = 4.dp
    val side = ((LocalSize.current.width - 32.dp - gap * 6).value / 7f).dp

    Frame(props, c) {
      Column(modifier = GlanceModifier.fillMaxSize()) {
        Label("Days read", c)
        Text((props?.optInt("count") ?: 0).toString(), style = style(c.fg, 44.sp, FontWeight.Medium, serif = true))
        Text("of the last 7 days", style = style(c.mut, 12.sp), maxLines = 1)
        Spacer(modifier = GlanceModifier.defaultWeight())
        Strip(days.size, gap) { i ->
          when (val state = days[i]) {
            "today-open" -> Outlined(side, 22.dp, c.mut, c.bg)
            else -> {
              val fill = when (state) {
                "today-read" -> c.gold
                "read" -> c.mut
                else -> c.track
              }
              Box(modifier = GlanceModifier.size(side, 22.dp).background(fill)) {}
            }
          }
        }
      }
    }
  }
}

class ReadingDaysReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = ReadingDaysWidget()
}
