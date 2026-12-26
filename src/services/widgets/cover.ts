import { copyAsync, deleteAsync, getInfoAsync, readDirectoryAsync } from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { widgetsDirectory } from 'expo-widgets';

const COVER_PREFIX = 'cover-';
/**
 * Width of the shared cover, in pixels. WidgetKit refuses to archive a widget
 * holding an image larger than the widget itself (a 992x1586 EPUB cover
 * turned the small widget into an error box), and the largest cover drawn is
 * 88pt wide in the medium widget, 264px at 3x.
 */
const COVER_WIDTH = 300;

function widgetsFolder(): string | null {
  if (!widgetsDirectory) return null;
  return widgetsDirectory.endsWith('/') ? widgetsDirectory : `${widgetsDirectory}/`;
}

/**
 * A copy of the cover where the widget can see it. The app's own covers live
 * in its Documents folder, which the widget extension cannot open, so the one
 * cover in use is copied into the shared app-group folder, scaled down to
 * what a widget can hold, and any earlier one deleted. Remote covers are left
 * out: the widget draws a plain cover.
 */
export async function shareCover(bookId: string, coverUrl: string | null): Promise<string | null> {
  const folder = widgetsFolder();
  if (!folder || !coverUrl?.startsWith('file://')) return null;
  // The width is in the name, so a change to it replaces covers shared before.
  const name = `${COVER_PREFIX}${bookId}-${COVER_WIDTH}.jpg`;
  const target = `${folder}${name}`;

  if (!(await getInfoAsync(target)).exists) {
    if (!(await getInfoAsync(coverUrl)).exists) return null;
    const image = await ImageManipulator.manipulate(coverUrl).resize({ width: COVER_WIDTH }).renderAsync();
    const scaled = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
    await copyAsync({ from: scaled.uri, to: target });
    await deleteAsync(scaled.uri, { idempotent: true });
  }
  for (const file of await readDirectoryAsync(folder)) {
    if (file.startsWith(COVER_PREFIX) && file !== name) await deleteAsync(`${folder}${file}`, { idempotent: true });
  }
  return target;
}
