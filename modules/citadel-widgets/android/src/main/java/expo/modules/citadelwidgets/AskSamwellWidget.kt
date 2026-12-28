package expo.modules.citadelwidgets

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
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
 * Ask Samwell: a way straight into a conversation with him. The field is
 * drawn, not real (a widget cannot take typing); a tap opens the Samwell
 * page with its composer up. The gold thing is the field's caret.
 */
internal class AskSamwellWidget : CitadelWidget("AskSamwell") {
  @Composable
  override fun Draw(props: JSONObject?) {
    val c = palette(props)
    val title = props?.optString("title").orEmpty()
    val ask = if (title.isNotEmpty()) "Ask about $title" else "Ask Samwell anything"
    Frame(props, c) {
      Column(modifier = GlanceModifier.fillMaxSize()) {
        Label("Samwell", c)
        Spacer(modifier = GlanceModifier.height(10.dp))
        Text(ask, style = style(c.fg, 20.sp, FontWeight.Medium, serif = true), maxLines = 2)
        Spacer(modifier = GlanceModifier.defaultWeight())
        Box(modifier = GlanceModifier.fillMaxWidth().height(38.dp).background(c.mut).padding(1.dp)) {
          Row(
            modifier = GlanceModifier.fillMaxSize().background(c.bg).padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Box(modifier = GlanceModifier.size(2.dp, 16.dp).background(c.gold)) {}
            Spacer(modifier = GlanceModifier.width(8.dp))
            Text("Ask him", style = style(c.mut, 14.sp))
          }
        }
      }
    }
  }
}

class AskSamwellReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AskSamwellWidget()
}
