/**
 * What the server and the app agree on about things attached to a message.
 * Only images so far.
 *
 * The one copy of every figure here: the phone keeps to them when it makes a
 * photo and builds a request, and the server refuses a request that does not.
 */

/**
 * What one image counts as against a conversation's token budget.
 *
 * A model charges an image by its pixels, not by the length of its encoding.
 * Read as text, one photo's base64 comes to about 167,000 tokens, which is
 * more than the whole budget and would summarise away the conversation around
 * it. A flat figure on the generous side for a photo scaled down to send.
 */
export const IMAGE_TOKEN_ESTIMATE = 2_500;

/** The most images one message carries. */
export const MAX_IMAGES_PER_MESSAGE = 4;

/** The largest one image may be, counted in the bytes of the file. */
export const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

/** The same limit counted in base64 characters, four for every three bytes. */
export const MAX_IMAGE_BASE64_LENGTH = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/**
 * How many of the reader's turns still send their images: the most recent ones
 * that have any, the turn being sent included.
 *
 * The whole conversation goes out on every request, so without a window every
 * photo ever shared would be uploaded, and paid for, on every later message.
 */
export const IMAGE_HISTORY_TURNS = 2;

/** The most images one request carries: a full message in each turn of the window. */
export const MAX_IMAGES_PER_REQUEST = MAX_IMAGES_PER_MESSAGE * IMAGE_HISTORY_TURNS;

/**
 * What the phone makes of a photo before sending it: this long edge, as a JPEG
 * at this quality. About the largest size a model reads without scaling it down
 * itself, and a few hundred kilobytes.
 */
export const IMAGE_MAX_EDGE = 1568;
export const IMAGE_JPEG_QUALITY = 0.8;

/**
 * The line that stands where images were, for anyone who is not given them: a
 * turn outside the window, a summary, a connector's result, or Samwell on the
 * phone, who cannot see.
 */
export function imageStandIn(count: number): string {
  return count === 1
    ? '[A photo was here. You cannot see it.]'
    : `[${count} photos were here. You cannot see them.]`;
}

/**
 * A message's words with the stand-in for its images over them.
 *
 * One function for the phone and the server, so a message whose photos have
 * left the window reads exactly as the server read it when they were there.
 * Compaction's checkpoints are matched on those words.
 */
export function textWithStandIn(words: string, images: number): string {
  if (images === 0) return words;
  return words ? `${imageStandIn(images)}\n${words}` : imageStandIn(images);
}

/**
 * Which messages still send their images: the ids of the reader's most recent
 * `turns` messages that have any. `messages` is the conversation oldest first,
 * the one being sent last.
 */
export function messagesKeepingImages(
  messages: readonly { id: string; role: string; images: number }[],
  turns: number = IMAGE_HISTORY_TURNS,
): ReadonlySet<string> {
  const withImages = messages.filter((m) => m.role === 'user' && m.images > 0);
  return new Set(withImages.slice(Math.max(0, withImages.length - turns)).map((m) => m.id));
}

/** An image part of a message's content, as `@tanstack/ai` shapes it. */
export type ImageContentPart = { type: 'image'; source: { value: string } };

/** The part the phone sends: the file's bytes, inline. */
export type InlineImagePart = {
  type: 'image';
  source: { type: 'data'; value: string; mimeType: ImageMimeType };
};

export function inlineImagePart(base64: string, mimeType: ImageMimeType): InlineImagePart {
  return { type: 'image', source: { type: 'data', value: base64, mimeType } };
}

export function isImagePart(part: unknown): part is ImageContentPart {
  return typeof part === 'object' && part !== null && (part as { type?: unknown }).type === 'image';
}

/** The images in a message's content, which is a string or a list of parts. */
export function imagesIn(content: unknown): ImageContentPart[] {
  return Array.isArray(content) ? content.filter(isImagePart) : [];
}

/** Why a request's attachments are not taken. */
export type AttachmentRefusal =
  /** Something that is not words or an image. */
  | 'unsupported_attachment'
  /** More than `MAX_IMAGES_PER_MESSAGE` in one message. */
  | 'too_many_images'
  /** More messages with images than the history window sends. */
  | 'too_many_image_turns'
  | 'image_too_large'
  /** Not a jpeg, png or webp. */
  | 'image_type'
  /** Not the file's bytes inline: an address, or text that is not that image. */
  | 'image_data';

/** The bytes a base64 string decodes to, without decoding it. */
export function decodedBase64Bytes(value: string): number {
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((value.length * 3) / 4) - padding);
}

/** How a file of each type starts, in base64. A WebP is a RIFF file. */
const BASE64_START: Record<ImageMimeType, string> = {
  'image/jpeg': '/9j/',
  'image/png': 'iVBORw0KGgo',
  'image/webp': 'UklGR',
};

function isImageMimeType(value: unknown): value is ImageMimeType {
  return (IMAGE_MIME_TYPES as readonly unknown[]).includes(value);
}

/** What is wrong with one image part, or null when nothing is. */
export function checkImagePart(part: unknown): AttachmentRefusal | null {
  const source = (part as { source?: { type?: unknown; value?: unknown; mimeType?: unknown } } | null)?.source;
  if (source?.type !== 'data' || typeof source.value !== 'string') return 'image_data';
  if (!isImageMimeType(source.mimeType)) return 'image_type';
  // Size before anything that reads the whole string.
  if (source.value.length > MAX_IMAGE_BASE64_LENGTH || decodedBase64Bytes(source.value) > MAX_IMAGE_BYTES) {
    return 'image_too_large';
  }
  return source.value.startsWith(BASE64_START[source.mimeType]) ? null : 'image_data';
}

/** Content parts that are attachments this app does not take. */
const REFUSED_PARTS = new Set(['audio', 'video', 'document']);

/**
 * Everything wrong with the attachments of a whole conversation, as the first
 * thing found, or null. Any message may hold content parts, so every one is
 * read; the history window counts the reader's.
 */
export function checkAttachments(
  messages: readonly { role: string; content?: unknown }[],
): AttachmentRefusal | null {
  let turnsWithImages = 0;
  let total = 0;
  for (const { role, content } of messages) {
    if (!Array.isArray(content)) continue;
    if (content.some((part) => REFUSED_PARTS.has((part as { type?: string } | null)?.type ?? ''))) {
      return 'unsupported_attachment';
    }
    const images = imagesIn(content);
    if (images.length === 0) continue;
    if (images.length > MAX_IMAGES_PER_MESSAGE) return 'too_many_images';
    for (const image of images) {
      const refusal = checkImagePart(image);
      if (refusal) return refusal;
    }
    total += images.length;
    if (role === 'user') turnsWithImages += 1;
  }
  if (turnsWithImages > IMAGE_HISTORY_TURNS || total > MAX_IMAGES_PER_REQUEST) return 'too_many_image_turns';
  return null;
}
