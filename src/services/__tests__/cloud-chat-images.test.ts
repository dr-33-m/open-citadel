import { checkAttachments, imageStandIn, inlineImagePart, textWithStandIn } from 'samwell-shared';
import { describe, expect, it, vi } from 'vitest';

import type { ChatImage } from '@/utils/chat-image';

/* A file's "bytes" are its address, so a test can see which were read. A missing file reads as null. */
vi.mock('@/services/chat-image-files', () => ({
  chatImageBase64: async (uri: string) => (uri.includes('gone') ? null : `/9j/${uri}`),
}));

const { cloudMessages } = await import('@/services/cloud-chat-images');

const photo = (id: string): ChatImage => ({ id, uri: id, mimeType: 'image/jpeg', width: 10, height: 10 });
const part = (id: string) => inlineImagePart(`/9j/${id}`, 'image/jpeg');
const text = (content: string) => ({ type: 'text', content });
const turn = (id: string, content: string, ...images: string[]) => ({
  id,
  role: 'user' as const,
  content,
  createdAt: '2026-01-01',
  ...(images.length ? { images: images.map(photo) } : {}),
});
const reply = (id: string) => ({ id, role: 'assistant' as const, content: 'I see.', createdAt: '2026-01-01' });

describe('what the cloud is sent', () => {
  it('is words alone for a message without photos', async () => {
    const sent = await cloudMessages([turn('a', 'Hello'), reply('b')], 'And again');
    expect(sent.outgoing).toBe('And again');
    expect(sent.history.map((m) => m.parts)).toEqual([[text('Hello')], [text('I see.')]]);
  });

  it('sends the words and the photos of the message going out', async () => {
    const sent = await cloudMessages([], 'What is this?', [photo('one'), photo('two')]);
    expect(sent.outgoing).toEqual({ content: [text('What is this?'), part('one'), part('two')] });
  });

  it('sends photos with no words at all', async () => {
    const sent = await cloudMessages([], '', [photo('one')]);
    expect(sent.outgoing).toEqual({ content: [part('one')] });
  });

  const history = [turn('a', 'First', 'a1'), reply('r1'), turn('b', 'Second', 'b1', 'b2'), reply('r2'), turn('c', '', 'c1')];

  it('keeps the photos of the two latest turns that have any, and stands in for older ones', async () => {
    const sent = await cloudMessages(history, 'Just words now');
    expect(sent.history.map((m) => m.parts)).toEqual([
      [text(textWithStandIn('First', 1))],
      [text('I see.')],
      [text('Second'), part('b1'), part('b2')],
      [text('I see.')],
      [part('c1')],
    ]);
  });

  it('counts the message going out as one of the two', async () => {
    const sent = await cloudMessages(history, 'Look', [photo('new')]);
    expect(sent.history[2].parts).toEqual([text(`${imageStandIn(2)}\nSecond`)]);
    expect(sent.history[4].parts).toEqual([part('c1')]);
  });

  it('says a photo was there when its file has gone', async () => {
    const sent = await cloudMessages([turn('a', 'Mine', 'gone', 'kept')], 'Well?');
    expect(sent.history[0].parts).toEqual([text(textWithStandIn('Mine', 1)), part('kept')]);
  });

  it('leaves out tool rows', async () => {
    const tool = { id: 't', role: 'tool' as const, content: '{}', createdAt: '2026-01-01' };
    expect((await cloudMessages([tool], 'Hi')).history).toEqual([]);
  });

  it('is within the limits the server checks, however long the chat', async () => {
    const long = Array.from({ length: 6 }, (_, i) => turn(`t${i}`, 'Look', 'w', 'x', 'y', 'z'));
    const sent = await cloudMessages(long, 'And these', ['1', '2', '3', '4'].map(photo));
    const outgoing = sent.outgoing as { content: unknown[] };
    const request = [...sent.history.map((m) => ({ role: m.role, content: m.parts })), { role: 'user', content: outgoing.content }];
    expect(checkAttachments(request)).toBeNull();
  });
});
