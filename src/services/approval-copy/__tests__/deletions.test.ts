import { describe, expect, it, vi } from 'vitest';

vi.mock('@/stores/compass', () => ({ useCompassStore: { getState: () => ({ trackables: [] }) } }));

const { approvalCopy } = await import('@/services/approval-copy');
const ask = (toolName: string) => approvalCopy({ sessionId: 's', toolName, input: {} });

describe('what goes for good is asked about every time', () => {
  it.each(['delete_book', 'delete_collection', 'delete_note', 'delete_highlight', 'delete_thought'])('%s', (tool) => {
    expect(ask(tool)).toMatchObject({ destructive: true, confirmLabel: 'DELETE' });
  });

  it('emptying the queue is not a deletion, but is never remembered', () => {
    expect(ask('clear_queue')).toMatchObject({ destructive: false, once: true });
  });

  it('a rename can still be allowed for the session', () => {
    const copy = ask('rename_book');
    expect(copy.destructive).toBe(false);
    expect(copy.once).toBeUndefined();
  });
});
