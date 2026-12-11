import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { invalidateSamwellMemory } from '@/query-manager/samwell-memory/invalidate';
import { readChatImages, removeChatImages } from '@/services/chat-images';
import { books, chatMessages, chatSessions, chatSuggestions, highlights, journeyNotes, thoughts, type BookKind } from '@/db/schema';
import { isToolCallMessage } from '@/services/chat-transcript';
import type { ChatImage } from '@/utils/chat-image';
import { replyPreview } from '@/utils/reply-markers';
import { parseActivity, serializeActivity, type TurnActivity } from '@/utils/turn-activity';

/**
 * Chat sessions, shared by both surfaces.
 *
 * A Compass conversation is a chat: a transcript, a title, a place in history,
 * something to come back to. It differs from a reading chat by what Samwell is
 * focused on, not by how it is stored, so it lives in the same two tables and
 * is told apart by `kind`.
 *
 * This module is the one place that knows how those tables are read and
 * written. The reading store's own `createSession` stays where it is, because
 * seeding a book chat is genuinely reading-specific work: the spoiler
 * boundary, the passage context, the read-so-far excerpt. Everything that is
 * the same for both — listing, reading a transcript, appending, renaming,
 * deleting — is here, so the two cannot drift into disagreeing about what a
 * session is.
 */

/**
 * Which surface a conversation belongs to.
 *
 * `onboarding` is the concierge introduction. It is a session like the other
 * two — persisted, resumable across an app kill, read back by
 * `readMessages` — and being its own kind is the whole of what keeps it out of
 * the reading history sheet, since `listSessions` only ever asks for one.
 */
export type SessionKind = 'reading' | 'compass' | 'onboarding';

export type ChatSession = {
  id: string;
  bookId: string | null;
  bookTitle: string | null;
  /** A book, or a blog post's reader copy; null without one. */
  bookKind: BookKind | null;
  title: string;
  contextText: string | null;
  contextLocator: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessage: string | null;
};

export type ChatMessage = {
  id: string;
  sessionId: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  createdAt: string;
  /** Which engine it went through, which decides whether the journal may
   *  read it. See `chat_messages.via`. */
  via?: 'cloud' | 'device' | null;
  /** The steps and sources of the turn this reply ends. See `chat_messages.activity`. */
  activity?: TurnActivity | null;
  /** The photos the reader sent with it. Kept in `chat_images`, not on this row. */
  images?: ChatImage[];
};

/**
 * Which stored kinds each list shows.
 *
 * Reading and Compass were two surfaces with two histories. They are one
 * Samwell now, so the reading list is his whole history, Compass
 * conversations from before the merge included: each opens in the one
 * transcript and carries on there. Onboarding stays apart; it is his
 * introduction, not a chat anyone goes back to.
 */
const LISTED_KINDS: Record<SessionKind, SessionKind[]> = {
  reading: ['reading', 'compass'],
  compass: ['compass'],
  onboarding: ['onboarding'],
};

/** Every session a list shows, newest first, each with the last thing said in it. */
export function listSessions(kind: SessionKind): ChatSession[] {
  const rows = db
    .select({
      id: chatSessions.id,
      bookId: chatSessions.bookId,
      bookTitle: books.title,
      bookKind: books.kind,
      title: chatSessions.title,
      contextText: chatSessions.contextText,
      contextLocator: chatSessions.contextLocator,
      createdAt: chatSessions.createdAt,
      updatedAt: chatSessions.updatedAt,
    })
    .from(chatSessions)
    .leftJoin(books, eq(chatSessions.bookId, books.id))
    .where(inArray(chatSessions.kind, LISTED_KINDS[kind]))
    .orderBy(desc(chatSessions.updatedAt))
    .all();

  const previews = lastMessages();

  return rows.map((row) => ({
    id: row.id,
    bookId: row.bookId ?? null,
    bookTitle: row.bookTitle ?? null,
    bookKind: row.bookKind ?? null,
    title: row.title,
    contextText: row.contextText ?? null,
    contextLocator: row.contextLocator ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastMessage: previews.get(row.id) ?? null,
  }));
}

/** How much of the last message a history row shows. */
const PREVIEW_CHARS = 80;

/**
 * The last thing actually said in each session, as one query.
 *
 * This used to be a query per session, run inside the map: opening the history
 * sheet with forty conversations meant forty round trips on the JS thread, and
 * it ran again after every message sent. A window function does it once.
 *
 * It also filters properly. The old version took the single newest row and
 * dropped it only if it was a system message, so a session whose last row was
 * raw tool output or an `@@TOOL_CALL@@` request showed that as its preview,
 * and a session that ended on a system row showed nothing at all rather than
 * the last real turn.
 */
function lastMessages(): Map<string, string> {
  const rows = db.all<{ session_id: string; role: string; content: string }>(sql`
    SELECT session_id, role, content FROM (
      SELECT
        session_id,
        role,
        content,
        ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at DESC) AS rn
      FROM chat_messages
      WHERE role IN ('user', 'assistant')
    )
    WHERE rn = 1
  `);

  const previews = new Map<string, string>();
  for (const row of rows) {
    // A tool-call row is an assistant row carrying JSON, not something anybody
    // said. Rare as a last message, and unreadable when it happens.
    if (isToolCallMessage(row.content)) continue;
    // His replies carry card markers and markdown that one line cannot draw.
    // The reader's message with no words was photos alone.
    const text =
      row.role === 'assistant' ? replyPreview(row.content) : row.content.trim() || 'Photo';
    if (text) previews.set(row.session_id, text.slice(0, PREVIEW_CHARS));
  }
  return previews;
}

/** One session's transcript, oldest first. */
export function readMessages(sessionId: string): ChatMessage[] {
  const images = readChatImages(sessionId);
  return db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(chatMessages.createdAt)
    .all()
    .map((row) => ({
      id: row.id,
      sessionId: row.sessionId,
      role: row.role as ChatMessage['role'],
      content: row.content,
      createdAt: row.createdAt,
      via: row.via,
      activity: parseActivity(row.activity),
      images: images.get(row.id),
    }));
}

export function appendMessage(message: ChatMessage): void {
  db.insert(chatMessages).values(messageRow(message)).run();
}

/** Takes one message out of its conversation: a failed one, on its way to being sent again. */
export function removeMessage(messageId: string): void {
  db.delete(chatMessages).where(eq(chatMessages.id, messageId)).run();
}

/** A message as its row: the activity goes in as JSON, and the photos have a table of their own. */
export function messageRow({ images: _images, ...message }: ChatMessage): typeof chatMessages.$inferInsert {
  return { ...message, activity: serializeActivity(message.activity) };
}

/**
 * Move a session to the top of its history.
 *
 * The list orders by `updatedAt`, so without this a conversation you spoke in
 * five minutes ago sits below one you have not opened in a week.
 */
export function touchSession(sessionId: string, at = new Date().toISOString()): void {
  db.update(chatSessions).set({ updatedAt: at }).where(eq(chatSessions.id, sessionId)).run();
}

export function renameSession(sessionId: string, title: string): void {
  db.update(chatSessions).set({ title }).where(eq(chatSessions.id, sessionId)).run();
}

/**
 * Delete a session and everything hanging off it.
 *
 * Explicit deletes rather than relying on the cascade, because the same call
 * has to work on a device whose `chat_suggestions` foreign key predates the
 * cascade being declared.
 */
export function removeSession(sessionId: string): void {
  db.delete(chatMessages).where(eq(chatMessages.sessionId, sessionId)).run();
  db.delete(chatSuggestions).where(eq(chatSuggestions.sessionId, sessionId)).run();
  db.delete(chatSessions).where(eq(chatSessions.id, sessionId)).run();
  removeChatImages(sessionId);
  // What Samwell wrote down from it goes too: a deleted chat is one they did
  // not want kept, and these would go on being read back and sent to the cloud.
  db.delete(journeyNotes).where(eq(journeyNotes.sourceRef, `chat:${sessionId}`)).run();
  invalidateSamwellMemory();
  // A highlight or thought whose chat is gone offers a new one, not this.
  db.update(highlights).set({ chatSessionId: null }).where(eq(highlights.chatSessionId, sessionId)).run();
  db.update(thoughts).set({ chatSessionId: null }).where(eq(thoughts.chatSessionId, sessionId)).run();
}

/**
 * Whether a session is still there. A highlight or thought may still name a
 * chat deleted before `removeSession` cleared its links.
 */
export function sessionExists(sessionId: string): boolean {
  return db.select({ id: chatSessions.id }).from(chatSessions).where(eq(chatSessions.id, sessionId)).get() !== undefined;
}

/**
 * Whether nobody has actually said anything in this session.
 *
 * Counts user and assistant turns only. A reading session is seeded with a
 * system message the moment it is created, so "has rows" would call an
 * untouched chat used.
 */
export function isEmptySession(sessionId: string): boolean {
  const rows = db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.sessionId, sessionId),
        inArray(chatMessages.role, ['user', 'assistant']),
      ),
    )
    .all();
  return rows.length === 0;
}
