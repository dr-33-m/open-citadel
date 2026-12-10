import { ChatClient, clientTools } from '@tanstack/ai-client';
import { finishOnboardingTool, followBlogsTool } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { fakeCloud } from '../../../server/src/__tests__/fake-cloud';

/*
 * What `finish_onboarding` relies on in the ChatClient: a client tool that
 * never returns ends the turn with no request after it. Pinned here because a
 * library upgrade could change that, and it would cost the house a model call
 * per goodbye.
 */

const finish = { toolCalls: [{ id: 'finish', name: 'finish_onboarding', input: { goodbye: 'Enjoy.' } }] };
const followCard = { toolCalls: [{ id: 'blogs', name: 'follow_blogs', input: { blog_ids: ['x'] } }] };

function setUp(responses: Parameters<typeof fakeCloud>[0]) {
  const cloud = fakeCloud(responses, [followBlogsTool, finishOnboardingTool]);
  let finished = false;
  const client = new ChatClient({
    threadId: 't',
    connection: cloud.connection(),
    tools: clientTools(
      followBlogsTool.client(async () => ({ ok: true, followed: [], failed: [] })),
      finishOnboardingTool.client(async () => {
        finished = true;
        return new Promise<never>(() => {});
      }),
    ),
  });
  return { client, cloud, finished: () => finished };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

describe('a finish tool that never returns', () => {
  it('ends the first reply with no request after it', async () => {
    const chat = setUp([finish]);
    // Never settles, by design: `sendCloudChatTurn` does not wait for it.
    void chat.client.sendMessage('Thanks, that is all.');
    await settle();
    expect(chat.finished()).toBe(true);
    expect(chat.cloud.requests).toHaveLength(1);
    chat.client.dispose();
  });

  it.each([
    { answer: 'declined', approved: false, requests: 2 },
    // One request passes the approval on, the next carries what the tool did.
    { answer: 'allowed', approved: true, requests: 3 },
  ])('ends the turn after a card is $answer', async ({ approved, requests }) => {
    const chat = setUp([followCard, finish]);
    void chat.client.sendMessage('Blogs too.');
    await settle();
    const [card] = chat.client.getInterrupts();
    expect(card).toMatchObject({ kind: 'tool-approval', toolName: 'follow_blogs' });
    if (card?.kind === 'tool-approval') card.resolveInterrupt(approved);
    await settle();
    expect(chat.finished()).toBe(true);
    expect(chat.cloud.requests).toHaveLength(requests);
    chat.client.dispose();
  });
});
