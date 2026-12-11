import { describe, expect, it } from 'vitest';

import { withCostTier } from '../chat/cost-tier.js';

const post = (body: unknown) =>
  new Request('https://openrouter.test/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('withCostTier', () => {
  it('tells the router how much to spend', async () => {
    const out = await withCostTier(post({ model: 'openrouter/auto', messages: [] }), 'low');
    expect(await out.json()).toEqual({
      model: 'openrouter/auto',
      messages: [],
      plugins: [{ id: 'auto-router', cost_tier: 'low' }],
    });
  });

  it('keeps what else was asked of the router, such as the models that may answer', async () => {
    const out = await withCostTier(
      post({
        model: 'openrouter/auto',
        plugins: [{ id: 'web' }, { id: 'auto-router', allowed_models: ['a/b'] }],
      }),
      'high',
    );
    expect((await out.json()).plugins).toEqual([
      { id: 'web' },
      { id: 'auto-router', allowed_models: ['a/b'], cost_tier: 'high' },
    ]);
  });

  it('leaves the server\'s own model alone, and a request that is not JSON', async () => {
    const own = post({ model: 'z-ai/glm-5.3-flash', messages: [] });
    expect(await withCostTier(own, 'low')).toBe(own);
    const odd = new Request('https://openrouter.test/x', { method: 'POST', body: 'not json' });
    expect(await withCostTier(odd, 'low')).toBe(odd);
    const plain = post({ model: 'openrouter/auto' });
    expect(await withCostTier(plain, null)).toBe(plain);
  });

  it('is still a request the library can send: same address, method and a correct length', async () => {
    const out = await withCostTier(post({ model: 'openrouter/auto' }), 'low');
    expect(out.url).toBe('https://openrouter.test/api/v1/chat/completions');
    expect(out.method).toBe('POST');
    expect(out.headers.get('content-length')).toBeNull();
    expect(out.headers.get('content-type')).toBe('application/json');
  });
});
