import { describe, expect, it } from 'vitest';

import { withoutRoute } from '../without-route';

const stack = (index: number, ...keys: string[]) => ({ index, routes: keys.map((key) => ({ key })) });
const keys = (state: ReturnType<typeof stack>) => state.routes.map((r) => r.key);

describe('withoutRoute', () => {
  it('takes a screen out from under the one on show, which stays on show', () => {
    const next = withoutRoute(stack(2, 'hub', 'player', 'reader'), 'player');
    expect(keys(next)).toEqual(['hub', 'reader']);
    expect(next.index).toBe(1);
  });

  it('keeps the focus off a preloaded screen waiting after it', () => {
    const next = withoutRoute(stack(2, 'hub', 'player', 'reader', 'preloaded'), 'player');
    expect(keys(next)).toEqual(['hub', 'reader', 'preloaded']);
    expect(next.routes[next.index].key).toBe('reader');
  });

  it('leaves the focus alone when the screen taken out was after it', () => {
    const next = withoutRoute(stack(0, 'hub', 'player'), 'player');
    expect(next.index).toBe(0);
  });

  it('is the same state when the screen is not in the stack', () => {
    const state = stack(0, 'hub');
    expect(withoutRoute(state, 'player')).toBe(state);
  });
});
