/**
 * A photo in a chat, and what the phone decides about one. Pure.
 */
import { IMAGE_MAX_EDGE, textWithStandIn, type ImageMimeType } from 'samwell-shared';

export type ChatImage = {
  id: string;
  /** Where the file is on this phone: the cache while it waits to be sent, the app's documents after. */
  uri: string;
  mimeType: ImageMimeType;
  width: number;
  height: number;
};

/**
 * A message's words as a model that is not being given its photos reads them:
 * Samwell on the phone, who cannot see, and anything built from words alone.
 */
export function spokenContent(message: { content: string; images?: readonly unknown[] }): string {
  return textWithStandIn(message.content, message.images?.length ?? 0);
}

/**
 * How to shrink a photo to the size that is sent: the longer edge brought down
 * to `IMAGE_MAX_EDGE`, the other following. Null for one already that small,
 * which is never scaled up.
 */
export function resizeToSend(width: number, height: number): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= IMAGE_MAX_EDGE) return null;
  return width >= height ? { width: IMAGE_MAX_EDGE } : { height: IMAGE_MAX_EDGE };
}
