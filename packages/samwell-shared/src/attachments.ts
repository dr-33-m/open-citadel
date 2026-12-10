/**
 * What the server and the app agree on about things attached to a message.
 * Only images so far.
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

/** An image part of a message's content, as `@tanstack/ai` shapes it. */
export type ImageContentPart = { type: 'image'; source: { value: string } };

export function isImagePart(part: unknown): part is ImageContentPart {
  return typeof part === 'object' && part !== null && (part as { type?: unknown }).type === 'image';
}

/** The images in a message's content, which is a string or a list of parts. */
export function imagesIn(content: unknown): ImageContentPart[] {
  return Array.isArray(content) ? content.filter(isImagePart) : [];
}
