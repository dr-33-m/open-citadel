package expo.modules.citadelwidgets

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import org.json.JSONArray
import org.json.JSONObject

/**
 * What each widget shows, as the app last pushed it.
 *
 * The app (`services/widgets`) hands over a timeline per widget: entries of
 * `{ at, props }`, `at` in epoch milliseconds, the same props the iOS widgets
 * get. They are kept in shared preferences, which the widgets read inside
 * their composition, so a widget placed after the last push still has
 * something to draw. Each widget draws the latest entry already due: Reading
 * days and Compass carry tomorrow's entry from midnight, A line you kept
 * carries a day of highlights.
 */
internal object WidgetStore {
  private const val FILE = "citadel_widgets"

  /** Bumped on every push, so a running widget session recomposes. */
  val VERSION: Preferences.Key<Int> = intPreferencesKey("citadel_version")

  private val widgets: Map<String, () -> GlanceAppWidget> = mapOf(
    "ContinueReading" to { ContinueReadingWidget() },
    "ReadingDays" to { ReadingDaysWidget() },
    "LineYouKept" to { LineYouKeptWidget() },
    "CompassToday" to { CompassTodayWidget() },
    "AskSamwell" to { AskSamwellWidget() },
  )

  fun write(context: Context, name: String, entries: String) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(name, entries).apply()
  }

  /** The props of the latest entry due now, or the earliest one if none is due yet; null before any push. */
  fun current(context: Context, name: String, now: Long = System.currentTimeMillis()): JSONObject? {
    val raw = context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(name, null) ?: return null
    return try {
      val entries = JSONArray(raw)
      var due: JSONObject? = null
      var dueAt = Long.MIN_VALUE
      var first: JSONObject? = null
      var firstAt = Long.MAX_VALUE
      for (i in 0 until entries.length()) {
        val entry = entries.getJSONObject(i)
        val at = entry.optLong("at")
        val props = entry.optJSONObject("props") ?: continue
        if (at <= now && at >= dueAt) {
          due = props
          dueAt = at
        }
        if (at < firstAt) {
          first = props
          firstAt = at
        }
      }
      due ?: first
    } catch (_: Exception) {
      null
    }
  }

  /** Redraws every placed instance of the widget called `name`. */
  suspend fun refresh(context: Context, name: String) {
    val widget = widgets[name]?.invoke() ?: return
    val manager = GlanceAppWidgetManager(context)
    for (id in manager.getGlanceIds(widget.javaClass)) {
      updateAppWidgetState(context, id) { prefs -> prefs[VERSION] = (prefs[VERSION] ?: 0) + 1 }
      widget.update(context, id)
    }
  }
}
