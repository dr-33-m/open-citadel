package expo.modules.citadelwidgets

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Box
import androidx.glance.layout.Row
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import org.json.JSONObject

/**
 * Citadel Frame for Glance: the palette, the small caps label, square boxes
 * drawn with an outline, and the frame every widget sits in. The colours are
 * the iOS widgets' (`features/widgets/layouts`), so the two platforms match.
 */
internal data class Palette(
  val bg: Color,
  val card: Color,
  val fg: Color,
  val mut: Color,
  val gold: Color,
  val track: Color,
  val line: Color,
)

internal fun palette(props: JSONObject?): Palette =
  if (props?.optString("mode") == "light") {
    Palette(
      bg = Color(0xFFFDFAF4), card = Color(0xFFF5EEE0), fg = Color(0xFF1C1510), mut = Color(0xFF6B6050),
      gold = Color(0xFFB8861A), track = Color(0xFFEDE5D4), line = Color(0xFFD8CCB4),
    )
  } else {
    Palette(
      bg = Color(0xFF131313), card = Color(0xFF1C1B1B), fg = Color(0xFFD0C5AF), mut = Color(0xFF8A8378),
      gold = Color(0xFFF2CA50), track = Color(0xFF2A2827), line = Color(0xFF2F2D2A),
    )
  }

/**
 * Which of the iOS sizes this instance is closest to, from the space the
 * launcher gave it. Android cells are taller than iOS ones (a two row widget
 * is about 230dp, an iOS medium 155pt), so a two row widget is still medium.
 */
internal enum class Family { Small, Medium, Large }

@Composable
internal fun family(): Family {
  val size = LocalSize.current
  return when {
    size.width < 200.dp -> Family.Small
    size.height >= 320.dp -> Family.Large
    else -> Family.Medium
  }
}

internal fun style(
  color: Color,
  size: TextUnit,
  weight: FontWeight = FontWeight.Normal,
  serif: Boolean = false,
) = TextStyle(
  color = ColorProvider(color),
  fontSize = size,
  fontWeight = weight,
  fontFamily = if (serif) FontFamily.Serif else null,
)

/** The small caps line at the top of a widget. Glance has no letter spacing, so it is spaced by hand. */
@Composable
internal fun Label(text: String, c: Palette, modifier: GlanceModifier = GlanceModifier) {
  Text(
    text = text.uppercase().toCharArray().joinToString(" "),
    style = style(c.mut, 10.sp, FontWeight.Medium),
    maxLines = 1,
    // Read as the word, not letter by letter.
    modifier = modifier.semantics { contentDescription = text },
  )
}

/** A square drawn as an outline: Glance has no borders, so a box of `edge` holds a box of `fill`. */
@Composable
internal fun Outlined(width: Dp, height: Dp, edge: Color, fill: Color, stroke: Dp = 1.dp) {
  Box(modifier = GlanceModifier.size(width, height).background(edge).padding(stroke)) {
    Box(modifier = GlanceModifier.fillMaxSize().background(fill)) {}
  }
}

/** Opens `url` (an app deep link) in the app. */
/** Most children a Glance Row or Column can hold; past it the rest are dropped without a word. */
private const val GLANCE_MAX_CHILDREN = 10

/**
 * `count` items in a row, `gap` apart, nested in rows of ten so none is
 * dropped by Glance's child limit. Each item is drawn by `item(i)`.
 */
@Composable
internal fun Strip(count: Int, gap: Dp, item: @Composable (index: Int) -> Unit) {
  Row {
    for (start in 0 until count step GLANCE_MAX_CHILDREN) {
      Row {
        for (i in start until minOf(count, start + GLANCE_MAX_CHILDREN)) {
          // The gap is a clear box's padding: on the item itself it would take the item's colour.
          Box(modifier = if (i > 0) GlanceModifier.padding(start = gap) else GlanceModifier) { item(i) }
        }
      }
    }
  }
}

internal fun opener(context: Context, url: String?): GlanceModifier {
  if (url.isNullOrEmpty()) return GlanceModifier
  val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
    .setPackage(context.packageName)
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
  return GlanceModifier.clickable(actionStartActivity(intent))
}

/**
 * The frame every widget sits in: its background, the launcher's corner
 * radius (rounding is the system's, the inside stays square), the standard
 * inner margin, and the tap.
 */
@Composable
internal fun Frame(props: JSONObject?, c: Palette, padded: Boolean = true, content: @Composable () -> Unit) {
  val context = LocalContext.current
  var modifier = GlanceModifier.fillMaxSize().appWidgetBackground().background(c.bg)
    .cornerRadius(android.R.dimen.system_app_widget_background_radius)
    .then(opener(context, props?.optString("url")))
  if (padded) modifier = modifier.padding(16.dp)
  Box(modifier = modifier) { content() }
}

/**
 * A cover from the app's files, decoded small. A widget is drawn in another
 * process from a parcel with a size limit, so a full-size EPUB cover would
 * be refused; the app already shares a 300px copy, and this keeps it there.
 */
internal fun coverBitmap(uri: String?): Bitmap? {
  if (uri.isNullOrEmpty()) return null
  val path = Uri.parse(uri).path ?: return null
  return try {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= 300) sample *= 2
    BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
  } catch (_: Exception) {
    null
  }
}
