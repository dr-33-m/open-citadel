import { describe, expect, it } from 'vitest';

import { connectorApprovalCopy, connectorToolStatus } from '@/services/approval-copy/connectors';

const NOTE = { pages: [{ properties: { title: 'On slow reading' }, content: 'Notes from today.' }] };
const WRITE = 'notion_notion-create-pages';

describe('asking before a connector writes', () => {
  it('names who gets it, and shows the title and the exact words', () => {
    const copy = connectorApprovalCopy(WRITE, NOTE)!;
    expect(copy.title).toContain('Notion');
    expect(copy.body).toContain('Notion');
    expect(copy.fields).toEqual([
      { label: 'TITLE', value: 'On slow reading' },
      { label: 'NOTE', value: 'Notes from today.' },
    ]);
  });

  it('never offers to remember the answer', () => {
    expect(connectorApprovalCopy(WRITE, NOTE)!.once).toBe(true);
  });

  it('shows a Notion note with its title and its words, and says nothing existing is changed', () => {
    const copy = connectorApprovalCopy(WRITE, NOTE)!;
    expect(copy.title).toBe('Save this note to Notion?');
    expect(copy.body).toContain('Nothing already in Notion is changed');
    expect(copy.fields).toEqual([
      { label: 'TITLE', value: 'On slow reading' },
      { label: 'NOTE', value: 'Notes from today.' },
    ]);
    expect(copy.once).toBe(true);
  });

  it('says which page a note goes inside, when it goes inside one', () => {
    const copy = connectorApprovalCopy(WRITE, { ...NOTE, parent: { page_id: 'abc123' } })!;
    expect(copy.fields).toContainEqual({ label: 'INSIDE THE PAGE', value: 'abc123' });
  });

  it('leaves every other tool to the usual wording', () => {
    expect(connectorApprovalCopy('delete_highlight', { id: '1' })).toBeNull();
  });
});

describe('the line while a connector is in hand', () => {
  it('names the service, and says when it is waiting on them', () => {
    expect(connectorToolStatus('notion_notion-search')).toBe('Asking Notion…');
    expect(connectorToolStatus('readwise_reader_list_tags')).toBe('Asking Readwise…');
    expect(connectorToolStatus(WRITE)).toBe('Waiting for your OK…');
    expect(connectorToolStatus(WRITE, { allowed: true })).toBe('Sending it to Notion…');
    expect(connectorToolStatus('search_library')).toBeNull();
  });
});
