/**
 * The photo files of the chats. They stay on the phone, in one folder per
 * chat, so a chat's photos go when it does.
 *
 * A file is named by where it sits under the app's documents folder, never by
 * its full address: iOS moves that folder when the app is updated.
 */
import { Directory, File, Paths } from 'expo-file-system';

const FOLDER = 'chat-images';

export function chatImagePath(sessionId: string, imageId: string): string {
  return `${FOLDER}/${sessionId}/${imageId}.jpg`;
}

export function chatImageUri(path: string): string {
  return new File(Paths.document, path).uri;
}

/** Moves a photo out of the cache into its chat's folder, and says where it is now. */
export function moveIntoChat(fromUri: string, sessionId: string, path: string): string {
  new Directory(Paths.document, FOLDER, sessionId).create({ intermediates: true, idempotent: true });
  const to = new File(Paths.document, path);
  new File(fromUri).moveSync(to);
  return chatImageUri(path);
}

export function deleteChatImageFolder(sessionId: string): void {
  try {
    const folder = new Directory(Paths.document, FOLDER, sessionId);
    if (folder.exists) folder.delete();
  } catch (error) {
    // The chat is deleted either way; a file left behind is not worth failing that.
    console.warn('[Chat] Could not delete a chat’s photos:', error);
  }
}

/** The file's bytes for sending, or null when it is no longer there. */
export async function chatImageBase64(uri: string): Promise<string | null> {
  try {
    const file = new File(uri);
    return file.exists ? await file.base64() : null;
  } catch {
    return null;
  }
}

/** Deletes one waiting photo the reader took back off the message. */
export function deleteImageFile(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // It is in the cache, which the system clears in its own time.
  }
}
