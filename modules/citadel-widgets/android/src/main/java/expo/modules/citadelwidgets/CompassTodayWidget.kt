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
 * Compass today: the habits that belong to today, which are done, and the
 * main goal's progress. The gold is the count done in the small and medium
 * sizes, and the main goal's bar in the large. The rows are decided by the
 * app (`features/widgets/utils/compass-today`); this only draws them.
 */
internal class CompassTodayWidget : CitadelWidget("CompassToday") {
  @Composable
  override fun Draw(props: JSONObject?) {
    val c = palette(props)
    val family = family()
    Frame(props, c) {
      if (props == null || !props.optBoolean("hasGoals")) {
        Column(modifier = GlanceModifier.fillMaxSize()) {
          Label("Today", c)
          Spacer(modifier = GlanceModifier.defaultWeight())
          Text("No goals yet", style = style(c.fg, 20.sp, FontWeight.Medium, serif = true))
          Text("Set one with Samwell.", style = style(c.mut, 12.sp), maxLines = 2)
        }
      } else {
        when (family) {
          Family.Small -> Small(props, c)
          Family.Medium -> Medium(props, c)
          Family.Large -> Large(props, c)
        }
      }
    }
  }

  private fun ofDone(props: JSONObject): String {
    val total = props.optInt("total")
    return if (total == 0) "nothing due today" else "of $total done"
  }

  private fun soFar(props: JSONObject): String {
    val goal = props.optJSONObject("goal") ?: return ""
    return if (goal.isNull("value")) "" else "${goal.optInt("value")} so far"
  }

  @Composable
  private fun Small(props: JSONObject, c: Palette) {
    val goal = props.optJSONObject("goal")
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Label("Today", c)
      Spacer(modifier = GlanceModifier.defaultWeight())
      Text(props.optInt("done").toString(), style = style(c.gold, 44.sp, FontWeight.Medium, serif = true))
      Text(ofDone(props), style = style(c.mut, 12.sp), maxLines = 1)
      Spacer(modifier = GlanceModifier.defaultWeight())
      if (goal != null) Text(goal.optString("title"), style = style(c.fg, 13.sp, FontWeight.Medium), maxLines = 1)
      val line = soFar(props)
      if (line.isNotEmpty()) Text(line, style = style(c.mut, 12.sp), maxLines = 1)
    }
  }

  @Composable
  private fun Medium(props: JSONObject, c: Palette) {
    Row(modifier = GlanceModifier.fillMaxSize()) {
      Column(modifier = GlanceModifier.width(78.dp).fillMaxHeight()) {
        Label("Today", c)
        Spacer(modifier = GlanceModifier.defaultWeight())
        Text(props.optInt("done").toString(), style = style(c.gold, 44.sp, FontWeight.Medium, serif = true))
        Text(ofDone(props), style = style(c.mut, 12.sp), maxLines = 2)
      }
      Spacer(modifier = GlanceModifier.width(16.dp))
      Column(modifier = GlanceModifier.defaultWeight()) { Rows(props, c, 4, 9, 13) }
    }
  }

  @Composable
  private fun Large(props: JSONObject, c: Palette) {
    val goal = props.optJSONObject("goal")
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
        Label("Today", c, GlanceModifier.defaultWeight())
        Text(props.optInt("done").toString(), style = style(c.fg, 28.sp, FontWeight.Medium, serif = true))
        Text(" " + ofDone(props), style = style(c.mut, 13.sp))
      }
      Spacer(modifier = GlanceModifier.height(18.dp))
      Rows(props, c, 5, 14, 14)
      Spacer(modifier = GlanceModifier.defaultWeight())
      if (goal != null) {
        Column(modifier = GlanceModifier.fillMaxWidth()) {
          Label("Main goal", c)
          Spacer(modifier = GlanceModifier.height(6.dp))
          Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
            Text(goal.optString("title"), style = style(c.fg, 22.sp, FontWeight.Medium, serif = true), maxLines = 1, modifier = GlanceModifier.defaultWeight())
            Text(soFar(props), style = style(c.mut, 13.sp))
          }
          val total = goal.optInt("total")
          if (total > 0) {
            Spacer(modifier = GlanceModifier.height(8.dp))
            val gap = 4.dp
            val side = ((LocalSize.current.width - 32.dp - gap * (total - 1)).value / total).dp
            Strip(total, gap) { i ->
              Box(modifier = GlanceModifier.size(side, 14.dp).background(if (i < goal.optInt("filled")) c.gold else c.track)) {}
            }
          }
        }
      }
    }
  }

  @Composable
  private fun Rows(props: JSONObject, c: Palette, max: Int, gap: Int, titleSize: Int) {
    val rows = props.optJSONArray("rows")
    val count = minOf(max, rows?.length() ?: 0)
    // Its own column, the gaps as padding: the rows and their spacers would
    // overrun the child limit of the column they sit in.
    Column(modifier = GlanceModifier.fillMaxWidth()) {
      for (i in 0 until count) {
        val row = rows!!.getJSONObject(i)
        val done = row.optBoolean("done")
        Row(
          modifier = GlanceModifier.fillMaxWidth().then(if (i > 0) GlanceModifier.padding(top = gap.dp) else GlanceModifier),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          val time = row.optString("time")
          if (time.isNotEmpty()) {
            Text(time, style = style(c.mut, 13.sp))
            Spacer(modifier = GlanceModifier.width(8.dp))
          }
          Text(
            row.optString("title"),
            style = style(if (done) c.mut else c.fg, titleSize.sp, if (done) FontWeight.Normal else FontWeight.Medium),
            maxLines = 1,
            modifier = GlanceModifier.defaultWeight(),
          )
          Mark(row.optJSONObject("mark"), done, c)
        }
      }
    }
  }

  @Composable
  private fun Mark(mark: JSONObject?, done: Boolean, c: Palette) {
    when (mark?.optString("kind")) {
      "check" ->
        if (mark.optBoolean("done")) {
          Box(modifier = GlanceModifier.size(14.dp).background(c.mut), contentAlignment = Alignment.Center) {
            Text("✓", style = style(c.bg, 10.sp, FontWeight.Bold))
          }
        } else {
          Outlined(14.dp, 14.dp, c.mut, c.bg)
        }
      "count" -> Text(mark.optString("text"), style = style(if (done) c.mut else c.fg, 12.sp, FontWeight.Medium), maxLines = 1)
      "rating" -> {
        val value = mark.optInt("value")
        Strip(mark.optInt("max"), 3.dp) { i ->
          if (i < value) Box(modifier = GlanceModifier.size(8.dp).background(c.mut)) {} else Outlined(8.dp, 8.dp, c.mut, c.bg)
        }
      }
      else -> {}
    }
  }
}

class CompassTodayReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = CompassTodayWidget()
}
