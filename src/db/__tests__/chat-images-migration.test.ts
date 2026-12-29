import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { appDb } from './app-db';

/*
 * The upgrade to 0031 on a phone that already has the app: its database was
 * built by the chain as it stood before, with a chat in it, and the new build
 * starts on top of that.
 */
const db = appDb();
vi.mock('@/db/client', () => ({ db }));
vi.mock('@/services/chat-image-files', () => ({
  chatImagePath: (session: string, id: string) => `chat-images/${session}/${id}.jpg`,
  chatImageUri: (path: string) => `file:///documents/${path}`,
  moveIntoChat: (_from: string, _session: string, path: string) => `file:///documents/${path}`,
  deleteChatImageFolder: vi.fn(),
}));
vi.mock('@/query-manager/samwell-memory/invalidate', () => ({ invalidateSamwellMemory: () => {} }));

type Chain = typeof import('../../../drizzle/migrations').default;

/** Starts the app with the migration chain as it stood after its first `count` migrations. */
async function startApp(count?: number) {
  vi.resetModules();
  vi.doMock('../../../drizzle/migrations', async () => {
    const all = (await vi.importActual<{ default: Chain }>('../../../drizzle/migrations')).default;
    const journal = { ...all.journal, entries: all.journal.entries.slice(0, count) };
    return { default: { ...all, journal } };
  });
  await (await import('@/db/migrations')).runMigrations();
}

const tables = () =>
  (db.all(sql`SELECT name FROM sqlite_master WHERE type IN ('table', 'index')`) as { name: string }[]).map((r) => r.name);

describe('upgrading an install to the chat photos table', () => {
  it('adds it, keeps what was there, and works with the old chats', async () => {
    await startApp(31);
    expect(tables()).not.toContain('chat_images');
    db.run(sql`INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES ('s1', 'Old chat', '2026-01-01', '2026-01-01')`);
    db.run(sql`INSERT INTO chat_messages (id, session_id, role, content, created_at) VALUES ('m1', 's1', 'user', 'Hello', '2026-01-01')`);

    await startApp();
    expect(tables()).toEqual(expect.arrayContaining(['chat_images', 'chat_images_session_idx']));

    const { readMessages, appendMessage, removeSession, listSessions } = await import('@/services/chat-sessions');
    const { keepChatImages } = await import('@/services/chat-images');
    expect(readMessages('s1')).toMatchObject([{ id: 'm1', content: 'Hello' }]);
    expect(readMessages('s1')[0].images).toBeUndefined();

    // Photos with no words, as the chat store keeps them.
    const photo = { id: 'p1', uri: 'file:///cache/a.jpg', mimeType: 'image/jpeg' as const, width: 1568, height: 1176 };
    const images = keepChatImages('s1', 'm2', [photo, { ...photo, id: 'p2' }]);
    appendMessage({ id: 'm2', sessionId: 's1', role: 'user', content: '', createdAt: '2026-01-02', images });

    // A reopened chat shows them, in the order they were added.
    expect(readMessages('s1')[1].images?.map((i) => i.uri)).toEqual([
      'file:///documents/chat-images/s1/p1.jpg',
      'file:///documents/chat-images/s1/p2.jpg',
    ]);
    expect(listSessions('reading')[0].lastMessage).toBe('Photo');
    // Keeping them again, which sending the message again does, adds nothing.
    expect(keepChatImages('s1', 'm2', images)).toEqual(images);
    expect(db.all(sql`SELECT id FROM chat_images`)).toHaveLength(2);

    const { deleteChatImageFolder } = await import('@/services/chat-image-files');
    removeSession('s1');
    expect(db.all(sql`SELECT id FROM chat_images`)).toEqual([]);
    expect(deleteChatImageFolder).toHaveBeenCalledWith('s1');
  });

  it('is part of a first install too', async () => {
    // The same database, already up to date: starting again changes nothing.
    await startApp();
    expect(tables()).toContain('chat_images');
  });
});
