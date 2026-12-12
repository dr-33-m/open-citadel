import { describe, expect, it } from 'vitest';

import { connectorApprovalCopy, connectorToolStatus } from '@/services/approval-copy/connectors';

const POST = {
  channelId: 'ch-1',
  channelName: 'opencitadel',
  text: 'Reading is the whole point.',
  mode: 'addToQueue',
  schedulingType: 'automatic',
};

const field = (input: unknown, label: string, tool = 'buffer_create_post') =>
  connectorApprovalCopy(tool, input)!.fields!.find((one) => one.label === label)?.value;

describe('asking before a connector writes', () => {
  it('names who gets it, and shows the channel, the time and the exact words', () => {
    const copy = connectorApprovalCopy('buffer_create_post', POST)!;
    expect(copy.title).toContain('Buffer');
    expect(copy.body).toContain('Buffer');
    expect(copy.fields).toEqual([
      { label: 'CHANNEL', value: 'opencitadel' },
      { label: 'WHEN', value: 'Added to your queue' },
      { label: 'POST', value: 'Reading is the whole point.' },
    ]);
  });

  it('never offers to remember the answer', () => {
    expect(connectorApprovalCopy('buffer_create_post', POST)!.once).toBe(true);
    expect(connectorApprovalCopy('buffer_create_idea', { content: { text: 'x' } })!.once).toBe(true);
  });

  it('says plainly when it goes out at once', () => {
    const copy = connectorApprovalCopy('buffer_create_post', { ...POST, mode: 'shareNow' })!;
    expect(copy.title).toBe('Post this now?');
    expect(copy.confirmLabel).toBe('POST IT');
    expect(field({ ...POST, mode: 'shareNow' }, 'WHEN')).toBe('Published right away');
  });

  it('shows a scheduled time, a draft and a reminder', () => {
    expect(field({ ...POST, mode: 'customScheduled', dueAt: '2026-12-24T09:00:00Z' }, 'WHEN')).toMatch(
      /^Scheduled for .*2026/,
    );
    expect(field({ ...POST, saveToDraft: true }, 'WHEN')).toBe('Saved as a draft');
    expect(field({ ...POST, schedulingType: 'notification' }, 'WHEN')).toContain('Buffer reminds you');
  });

  it('shows an idea with its title', () => {
    const copy = connectorApprovalCopy('buffer_create_idea', { content: { title: 'Thread', text: 'On slow reading' } })!;
    expect(copy.fields).toEqual([
      { label: 'TITLE', value: 'Thread' },
      { label: 'IDEA', value: 'On slow reading' },
    ]);
  });

  it('shows a Notion note with its title and its words, and says nothing existing is changed', () => {
    const copy = connectorApprovalCopy('notion_notion-create-pages', {
      pages: [{ properties: { title: 'On slow reading' }, content: 'Notes from today.' }],
    })!;
    expect(copy.title).toBe('Save this note to Notion?');
    expect(copy.body).toContain('Nothing already in Notion is changed');
    expect(copy.fields).toEqual([
      { label: 'TITLE', value: 'On slow reading' },
      { label: 'NOTE', value: 'Notes from today.' },
    ]);
    expect(copy.once).toBe(true);
  });

  it('leaves every other tool to the usual wording', () => {
    expect(connectorApprovalCopy('delete_highlight', { id: '1' })).toBeNull();
  });
});

describe('the line while a connector is in hand', () => {
  it('names the service, and says when it is waiting on them', () => {
    expect(connectorToolStatus('buffer_list_posts')).toBe('Asking Buffer…');
    expect(connectorToolStatus('readwise_reader_list_tags')).toBe('Asking Readwise…');
    expect(connectorToolStatus('notion_notion-create-pages')).toBe('Waiting for your OK…');
    expect(connectorToolStatus('buffer_create_post')).toBe('Waiting for your OK…');
    expect(connectorToolStatus('buffer_create_post', { allowed: true })).toBe('Sending it to Buffer…');
    expect(connectorToolStatus('search_library')).toBeNull();
  });
});
