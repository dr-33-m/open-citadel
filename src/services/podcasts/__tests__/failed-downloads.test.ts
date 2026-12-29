import { beforeAll, describe, expect, it, vi } from 'vitest';

import { migrateAppDb } from '@/db/__tests__/app-db';

import { db } from '@/db/client';
import { podcastEpisodes, podcasts, type EpisodeDownloadStatus } from '@/db/schema';
import { listShelf } from '@/services/podcasts/episodes';
import { pruneStalePreviews } from '@/services/podcasts/shows';

vi.mock('expo-crypto', () => ({ randomUUID: () => 'id' }));
vi.mock('@/db/client', async () => {
  const { appDb } = await import('@/db/__tests__/app-db');
  return { db: appDb() };
});

const NOW = new Date().toISOString();
const LONG_AGO = new Date(Date.now() - 30 * 86_400_000).toISOString();

const show = (id: string, state: 'subscribed' | 'preview') => ({
  id, feedUrl: `https://example.com/${id}.xml`, title: id, state, createdAt: LONG_AGO, updatedAt: LONG_AGO,
});
const episode = (id: string, podcastId: string, downloadStatus: EpisodeDownloadStatus) => ({
  id, podcastId, title: id, audioUrl: `https://example.com/${id}.mp3`, downloadStatus, addedAt: NOW, updatedAt: NOW,
});

beforeAll(async () => {
  await migrateAppDb();
  db.insert(podcasts)
    .values([show('followed', 'subscribed'), show('tried', 'preview'), show('kept', 'preview')])
    .run();
  db.insert(podcastEpisodes)
    .values([
      episode('none', 'followed', 'none'),
      episode('queued', 'followed', 'queued'),
      episode('downloading', 'followed', 'downloading'),
      episode('downloaded', 'followed', 'downloaded'),
      episode('failed', 'followed', 'failed'),
      episode('tried-failed', 'tried', 'failed'),
      episode('kept-downloaded', 'kept', 'downloaded'),
    ])
    .run();
});

describe('a download that failed', () => {
  it('is not in the Downloads list, which holds what is here or on its way', async () => {
    const ids = (await listShelf('downloads')).map((e) => e.id).sort();
    expect(ids).toEqual(['downloaded', 'downloading', 'kept-downloaded', 'queued']);
  });

  it('does not keep a show that was only looked at', async () => {
    expect(await pruneStalePreviews()).toEqual(['tried']);
  });
});
