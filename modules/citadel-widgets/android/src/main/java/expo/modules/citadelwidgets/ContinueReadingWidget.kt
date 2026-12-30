package expo.modules.citadelwidgets

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import org.json.JSONObject

/**
 * Continue reading: the book in hand. Small is the cover, the percent and a
 * bar; medium is the page itself (the last read line faded, then the next
 * lines opening on the gold mark), or the cover when the book's text is not
 * indexed yet. As on iOS, the mark opens the line rather than sitting in it.
 */
internal class ContinueReadingWidget : CitadelWidget("ContinueReading") {
  @Composable
  override fun Draw(props: JSONObject?) {
    val c = palette(props)
    val family = family()
    val inner = LocalSize.current.width - 32.dp
    Frame(props, c) {
      when {
        props == null || props.optBoolean("empty", true) -> Empty(c, family)
        family == Family.Small -> Small(props, c, inner)
        props.optString("after").isNotEmpty() -> Page(props, c, inner)
        else -> CoverRow(props, c, inner)
      }
    }
  }

  @Composable
  private fun Empty(c: Palette, family: Family) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Label("Continue reading", c)
      Spacer(modifier = GlanceModifier.defaultWeight())
      Text("Pick up a book", style = style(c.fg, if (family == Family.Small) 20.sp else 24.sp, FontWeight.Medium, serif = true))
      Text("The one you are reading shows here.", style = style(c.mut, 12.sp), maxLines = 2)
    }
  }

  @Composable
  private fun Small(props: JSONObject, c: Palette, inner: Dp) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Row(verticalAlignment = Alignment.Bottom) {
        Cover(props, c, 50.dp, 74.dp)
        Spacer(modifier = GlanceModifier.width(10.dp))
        Percent(props, c, 30)
      }
      Spacer(modifier = GlanceModifier.defaultWeight())
      Text(props.optString("title"), style = style(c.fg, 17.sp, FontWeight.Medium, serif = true), maxLines = 1)
      Text(props.optString("author"), style = style(c.mut, 11.sp), maxLines = 1)
      Spacer(modifier = GlanceModifier.height(8.dp))
      Bar(inner, props.optInt("percent") / 100f, c.gold, c.track)
    }
  }

  @Composable
  private fun Page(props: JSONObject, c: Palette, inner: Dp) {
    // Glance cannot cut text from the front, so the read line is trimmed
    // here to about what one line of the serif holds at this width.
    val perLine = (inner.value / 9.2f).toInt().coerceAtLeast(20)
    val before = props.optString("before").let { if (it.length <= perLine) it else "…" + tail(it, perLine - 1) }
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Row(modifier = GlanceModifier.fillMaxWidth()) {
        Label(props.optString("title"), c, GlanceModifier.defaultWeight())
        Label("${props.optInt("percent")}%", c)
      }
      Spacer(modifier = GlanceModifier.height(8.dp))
      if (before.isNotEmpty()) Text(before, style = style(c.mut, 18.sp, serif = true), maxLines = 1)
      Box(contentAlignment = Alignment.TopStart) {
        Text("  " + props.optString("after"), style = style(c.fg, 18.sp, serif = true), maxLines = if (before.isEmpty()) 4 else 3)
        Box(modifier = GlanceModifier.padding(top = 4.dp)) {
          Box(modifier = GlanceModifier.size(2.5.dp, 18.dp).background(c.gold)) {}
        }
      }
    }
  }

  @Composable
  private fun CoverRow(props: JSONObject, c: Palette, inner: Dp) {
    Row(modifier = GlanceModifier.fillMaxSize()) {
      Cover(props, c, 88.dp, 132.dp)
      Spacer(modifier = GlanceModifier.width(14.dp))
      Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
        Label("Continue reading", c)
        Spacer(modifier = GlanceModifier.height(6.dp))
        Text(props.optString("title"), style = style(c.fg, 20.sp, FontWeight.Medium, serif = true), maxLines = 2)
        Text(props.optString("author"), style = style(c.mut, 12.sp), maxLines = 1)
        Spacer(modifier = GlanceModifier.defaultWeight())
        Percent(props, c, 22)
        Spacer(modifier = GlanceModifier.height(6.dp))
        Bar(inner - 88.dp - 14.dp, props.optInt("percent") / 100f, c.gold, c.track)
      }
    }
  }

  @Composable
  private fun Percent(props: JSONObject, c: Palette, size: Int) {
    Row(verticalAlignment = Alignment.Bottom) {
      Text(props.optInt("percent").toString(), style = style(c.fg, size.sp, FontWeight.Medium, serif = true))
      Text("%", style = style(c.mut, (size / 2).sp, FontWeight.Medium, serif = true), modifier = GlanceModifier.padding(bottom = (size / 8).dp))
    }
  }

  @Composable
  private fun Cover(props: JSONObject, c: Palette, width: Dp, height: Dp) {
    val bitmap = coverBitmap(props.optString("coverUri"))
    if (bitmap != null) {
      Image(
        provider = ImageProvider(bitmap),
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = GlanceModifier.size(width, height),
      )
    } else {
      Box(modifier = GlanceModifier.size(width, height).background(c.line).padding(1.dp)) {
        // The iOS sizes (10 on the small cover, 13 on the large), tighter on the small one so a long word fits.
        val small = width < 60.dp
        Box(modifier = GlanceModifier.fillMaxSize().background(c.card).padding(if (small) 4.dp else 6.dp)) {
          Text(props.optString("title"), style = style(c.fg, if (small) 10.sp else 13.sp, FontWeight.Medium, serif = true), maxLines = 4)
        }
      }
    }
  }
}

/** The last `max` characters of `text`, starting on a whole word. */
private fun tail(text: String, max: Int): String {
  val cut = text.takeLast(max)
  val space = cut.indexOf(' ')
  return if (space == -1) cut else cut.substring(space + 1)
}

class ContinueReadingReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: androidx.glance.appwidget.GlanceAppWidget = ContinueReadingWidget()
}
