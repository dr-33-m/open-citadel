/**
 * What the app says about photos, and how big it draws them. Pure.
 */
import { MAX_IMAGES_PER_MESSAGE } from 'samwell-shared';

/** The line under the toolbox's Photo tile. */
export function photoToolDetail(state: { onDevice: boolean; added: number }): string {
  if (state.onDevice) return 'Cloud only';
  return state.added === 0 ? 'None yet' : `${state.added} of ${MAX_IMAGES_PER_MESSAGE}`;
}

export const PHOTO_LIMIT_MESSAGE = `You can send ${MAX_IMAGES_PER_MESSAGE} photos at a time.`;
export const PHOTO_FAILED_MESSAGE = 'That photo could not be added. Try another one.';

/**
 * What to say about photos that were picked but not added, or null when they
 * all were. The worst news first: one line is all a toast has.
 */
export function leftOutMessage(leftOut: { tooLarge: number; failed: number; overLimit: number }): string | null {
  if (leftOut.failed > 0) {
    return leftOut.failed === 1 ? PHOTO_FAILED_MESSAGE : `${leftOut.failed} photos could not be added.`;
  }
  if (leftOut.tooLarge > 0) {
    return leftOut.tooLarge === 1 ? 'That photo is too big to send.' : `${leftOut.tooLarge} photos are too big to send.`;
  }
  return leftOut.overLimit > 0 ? PHOTO_LIMIT_MESSAGE : null;
}

/** A photo on its own in a message is drawn in its own shape, within these. */
const SOLO_WIDTH = 220;
const SOLO_MIN_HEIGHT = 120;
const SOLO_MAX_HEIGHT = 280;
/** Several are drawn as squares, two to a row. */
const TILE = 108;

export function photoSize(count: number, photo: { width: number; height: number }): { width: number; height: number } {
  if (count > 1) return { width: TILE, height: TILE };
  const height = photo.width > 0 ? Math.round((SOLO_WIDTH * photo.height) / photo.width) : SOLO_WIDTH;
  return { width: SOLO_WIDTH, height: Math.min(SOLO_MAX_HEIGHT, Math.max(SOLO_MIN_HEIGHT, height)) };
}
