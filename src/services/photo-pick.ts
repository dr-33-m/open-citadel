/**
 * Getting a photo off the phone, at the size that is sent: from the library or
 * the camera, its long edge brought down to 1568 px, saved as a JPEG.
 *
 * The library needs no permission (the system's own picker shows it, and hands
 * over only what was chosen). The camera asks.
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { IMAGE_JPEG_QUALITY, MAX_IMAGE_BYTES } from 'samwell-shared';

import { newId } from '@/services/rows';
import { resizeToSend, type ChatImage } from '@/utils/chat-image';

export type PhotoSource = 'library' | 'camera';

export type PhotoPick =
  | { kind: 'cancelled' }
  /** They have not let the app use the camera. */
  | { kind: 'denied' }
  | { kind: 'picked'; photos: ChatImage[]; leftOut: { tooLarge: number; failed: number; overLimit: number } };

/** Tried in order until the file is small enough. The first nearly always is. */
const QUALITIES = [IMAGE_JPEG_QUALITY, 0.6, 0.4];

/** A copy ready to send, or null when no quality gets it under the limit. */
async function prepare(uri: string): Promise<ChatImage | null> {
  const context = ImageManipulator.manipulate(uri);
  // Measured from the decoded picture: the picker's own figures can be zero,
  // or the sides the other way round for a photo the camera turned.
  const full = await context.renderAsync();
  const resize = resizeToSend(full.width, full.height);
  const image = resize ? await context.resize(resize).renderAsync() : full;

  for (const compress of QUALITIES) {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress });
    const file = new File(saved.uri);
    if (file.size <= MAX_IMAGE_BYTES) {
      return { id: newId(), uri: saved.uri, mimeType: 'image/jpeg', width: saved.width, height: saved.height };
    }
    file.delete();
  }
  return null;
}

/**
 * Asks for up to `room` photos and readies them. `onChosen` is called once they
 * are picked, when the wait becomes the app's.
 */
export async function pickPhotos(source: PhotoSource, room: number, onChosen: () => void): Promise<PhotoPick> {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { kind: 'denied' };

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: room > 1,
          selectionLimit: room,
        });
  if (result.canceled) return { kind: 'cancelled' };
  onChosen();

  const photos: ChatImage[] = [];
  // Not every Android picker holds to the limit it was given.
  const leftOut = { tooLarge: 0, failed: 0, overLimit: Math.max(0, result.assets.length - room) };
  // One at a time: several full-size photos decoded at once is a lot of memory.
  for (const asset of result.assets.slice(0, room)) {
    try {
      const photo = await prepare(asset.uri);
      if (photo) photos.push(photo);
      else leftOut.tooLarge += 1;
    } catch (error) {
      console.warn('[Chat] Could not ready a photo:', error instanceof Error ? error.message : 'unknown error');
      leftOut.failed += 1;
    }
  }
  return { kind: 'picked', photos, leftOut };
}
