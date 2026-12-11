/**
 * Which photos each message was sent with: the rows beside the files.
 */
import { asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { chatImages } from '@/db/schema';
import { chatImagePath, chatImageUri, deleteChatImageFolder, moveIntoChat } from '@/services/chat-image-files';
import type { ChatImage } from '@/utils/chat-image';

/**
 * Moves a message's photos into its chat and records them, and hands them back
 * with where they are now. One already kept is left as it is, which is what a
 * message being sent again gives this.
 */
export function keepChatImages(sessionId: string, messageId: string, images: readonly ChatImage[]): ChatImage[] {
  const kept = new Set(
    db.select({ id: chatImages.id }).from(chatImages).where(eq(chatImages.messageId, messageId)).all().map((r) => r.id),
  );
  return images.map((image, position) => {
    if (kept.has(image.id)) return image;
    const path = chatImagePath(sessionId, image.id);
    const uri = moveIntoChat(image.uri, sessionId, path);
    const { id, mimeType, width, height } = image;
    db.insert(chatImages).values({ id, sessionId, messageId, path, mimeType, width, height, position }).run();
    return { ...image, uri };
  });
}

/** A chat's photos by the message they were sent with, in the order they were added. */
export function readChatImages(sessionId: string): Map<string, ChatImage[]> {
  const rows = db
    .select()
    .from(chatImages)
    .where(eq(chatImages.sessionId, sessionId))
    .orderBy(asc(chatImages.position))
    .all();
  const byMessage = new Map<string, ChatImage[]>();
  for (const { messageId, id, path, mimeType, width, height } of rows) {
    const images = byMessage.get(messageId) ?? [];
    images.push({ id, uri: chatImageUri(path), mimeType, width, height });
    byMessage.set(messageId, images);
  }
  return byMessage;
}

/** Everything a deleted chat held: its rows and its files. */
export function removeChatImages(sessionId: string): void {
  db.delete(chatImages).where(eq(chatImages.sessionId, sessionId)).run();
  deleteChatImageFolder(sessionId);
}
