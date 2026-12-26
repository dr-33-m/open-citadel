import { describe, expect, it } from 'vitest';

import { highlightTurns, TURN_HOURS } from '../highlight-rotation';

const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((id) => ({ id }));
const NOW = new Date(2026, 11, 23, 10, 17);

describe('highlightTurns', () => {
  it('starts now and turns on the local clock boundaries for a day', () => {
    const turns = highlightTurns(items, NOW);
    expect(turns).toHaveLength(24 / TURN_HOURS);
    expect(turns[0].date).toBe(NOW);
    expect(turns[1].date).toEqual(new Date(2026, 11, 23, 12));
    expect(turns.at(-1)!.date).toEqual(new Date(2026, 11, 24, 6));
  });

  it('is the same within a day, whenever it is pushed', () => {
    const later = highlightTurns(items, new Date(2026, 11, 23, 13, 5));
    const earlier = highlightTurns(items, NOW);
    expect(later[0].item).toBe(earlier[1].item);
  });

  it('shows different lines through a day', () => {
    const shown = new Set(highlightTurns(items, NOW).map((turn) => turn.item.id));
    expect(shown.size).toBeGreaterThan(4);
  });

  it('repeats a lone highlight and is empty with none', () => {
    expect(highlightTurns([{ id: 'only' }], NOW).every((turn) => turn.item.id === 'only')).toBe(true);
    expect(highlightTurns([], NOW)).toEqual([]);
  });
});
