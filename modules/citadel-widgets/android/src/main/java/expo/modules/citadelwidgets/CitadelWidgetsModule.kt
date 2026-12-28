package expo.modules.citadelwidgets

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app's way in to its Android widgets: `update(name, entries)` stores a
 * widget's timeline (a JSON array of `{ at, props }`) and redraws it.
 * Called from `services/widgets/push.android.ts`.
 */
class CitadelWidgetsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CitadelWidgets")

    AsyncFunction("update") Coroutine { name: String, entries: String ->
      WidgetStore.write(context, name, entries)
      WidgetStore.refresh(context, name)
    }
  }
}
