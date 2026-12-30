package expo.modules.citadelwidgets

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import org.json.JSONObject

/**
 * A line you kept: one of the reader's highlights, turning every few hours.
 * The one gold thing is the ribbon hanging from the top edge, a bookmark
 * left in the page, which is why this widget draws its own margins.
 */
internal class LineYouKeptWidget : CitadelWidget("LineYouKept") {
  @Composable
  override fun Draw(props: JSONObject?) {
    val c = palette(props)
    val family = family()
    val empty = props == null || props.optBoolean("empty", true)
    val title = props?.optString("title").orEmpty()
    val chapter = props?.optString("chapter").orEmpty()
    val source = if (family == Family.Small || chapter.isEmpty()) title else "$title, $chapter"
    val size = when (family) {
      Family.Small -> 18
      Family.Medium -> 19
      Family.Large -> 24
    }
    // As many lines as the height leaves after the margins, the label and the
    // source line: launchers give the same family very different heights.
    val room = LocalSize.current.height.value - 32 - 16 - 10 - 22
    val lines = (room / (size * 1.35f)).toInt().coerceIn(2, 12)

    Frame(props, c, padded = false) {
      Column(modifier = GlanceModifier.fillMaxSize().padding(16.dp)) {
        Label(if (family == Family.Small) "You kept" else "A line you kept", c, GlanceModifier.padding(end = 18.dp))
        Spacer(modifier = GlanceModifier.height(10.dp))
        if (empty) {
          Text("Keep a line", style = style(c.fg, 22.sp, FontWeight.Medium, serif = true))
          Text("Highlight a passage as you read and it comes back here.", style = style(c.mut, 12.sp), maxLines = 3)
        } else {
          Text(
            props!!.optString("text"),
            style = style(c.fg, size.sp, FontWeight.Medium, serif = true),
            maxLines = lines,
            modifier = GlanceModifier.defaultWeight(),
          )
          Text(source, style = style(c.mut, 12.sp), maxLines = 1)
        }
      }
      Box(modifier = GlanceModifier.fillMaxSize().padding(end = 22.dp), contentAlignment = Alignment.TopEnd) {
        Box(modifier = GlanceModifier.size(6.dp, 26.dp).background(c.gold)) {}
      }
    }
  }
}

class LineYouKeptReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = LineYouKeptWidget()
}
