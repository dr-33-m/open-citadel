package expo.modules.citadelwidgets

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.Preferences
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.currentState
import androidx.glance.layout.Box
import androidx.glance.layout.Row
import androidx.glance.layout.height
import androidx.glance.layout.width
import androidx.glance.state.GlanceStateDefinition
import androidx.glance.state.PreferencesGlanceStateDefinition
import androidx.compose.ui.graphics.Color
import org.json.JSONObject

/**
 * A widget drawn from the timeline the app pushed under `name`.
 *
 * Sized exactly (`SizeMode.Exact`): Glance cannot fill a bar by a fraction,
 * so bars and strips are measured from the size the launcher gives.
 */
internal abstract class CitadelWidget(private val name: String) : GlanceAppWidget() {
  override val sizeMode: SizeMode = SizeMode.Exact
  override val stateDefinition: GlanceStateDefinition<*> = PreferencesGlanceStateDefinition

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    provideContent {
      // Read so a push (which bumps it) recomposes a running session.
      currentState<Preferences>()[WidgetStore.VERSION]
      Draw(WidgetStore.current(LocalContext.current, name))
    }
  }

  @Composable
  abstract fun Draw(props: JSONObject?)
}

/** A square-ended bar: `fraction` of `width` in `fill`, the rest in `track`. */
@Composable
internal fun Bar(width: Dp, fraction: Float, fill: Color, track: Color, thickness: Dp = 3.dp) {
  val filled = (width.value * fraction.coerceIn(0f, 1f)).dp
  Row {
    if (filled > 0.dp) Box(modifier = GlanceModifier.width(filled).height(thickness).background(fill)) {}
    Box(modifier = GlanceModifier.width(width - filled).height(thickness).background(track)) {}
  }
}
