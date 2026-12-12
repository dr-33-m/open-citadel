import { describe, expect, it } from 'vitest';

import { MEMORY_PITCH, memoryView } from '@/features/samwell-memory/utils/memory-pitch';

describe('memoryView', () => {
  it('waits for the notes and for the plan to be known', () => {
    expect(memoryView({ loaded: false, status: 'none', kept: 0 })).toBe('loading');
    expect(memoryView({ loaded: true, status: 'unknown', kept: 0 })).toBe('loading');
  });

  it('pitches the plan to somebody without one who has nothing kept', () => {
    expect(memoryView({ loaded: true, status: 'none', kept: 0 })).toBe('pitch');
  });

  it('keeps what a lapsed plan left on the phone in their hands', () => {
    expect(memoryView({ loaded: true, status: 'none', kept: 3 })).toBe('list');
  });

  it('shows the list to a subscriber, empty or not', () => {
    expect(memoryView({ loaded: true, status: 'active', kept: 0 })).toBe('list');
    expect(memoryView({ loaded: true, status: 'active', kept: 5 })).toBe('list');
  });

  it('sells nothing where there is no cloud or it has not answered', () => {
    expect(memoryView({ loaded: true, status: 'unavailable', kept: 0 })).toBe('list');
    expect(memoryView({ loaded: true, status: 'unreachable', kept: 0 })).toBe('list');
  });
});

describe('the pitch', () => {
  it('is short, and has no em dash', () => {
    const words = [MEMORY_PITCH.title, MEMORY_PITCH.line, MEMORY_PITCH.wall, ...MEMORY_PITCH.points].join(' ');
    expect(words).not.toContain('—');
    expect(MEMORY_PITCH.points).toHaveLength(3);
  });
});
