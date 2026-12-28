import { describe, expect, it, vi } from 'vitest';

/*
 * The free introduction is one per account. A guest id is a device, made at
 * will, so it is never handed the grant: on the introduction's own routes it is
 * refused, and on the metered route its onboarding turns are not on the house.
 */
const { claims, identity } = vi.hoisted(() => {
  process.env.DATABASE_URL = 'file::memory:';
  process.env.OPENROUTER_API_KEY = 'test-key';
  return { claims: { house: 0, grant: 0 }, identity: { kind: 'guest' as 'guest' | 'account' } };
});

vi.mock('../identity.js', () => ({
  readIdentity: async () => ({ id: `${identity.kind}:one`, sub: 'one', kind: identity.kind }),
}));
vi.mock('../db.js', async (original) => ({
  ...(await original<typeof import('../db.js')>()),
  claimOnboardingTurn: async () => {
    claims.grant += 1;
    return { open: false, reason: 'used' };
  },
  claimHouseOnboardingTurn: async () => {
    claims.house += 1;
    return true;
  },
  onboardingGrantOpen: async () => true,
  completeOnboardingGrant: async () => undefined,
}));
vi.mock('../chat/admission.js', async (original) => ({
  ...(await original<typeof import('../chat/admission.js')>()),
  // A guest with no plan: refused at admission, which is where the turn has to go.
  admitTurn: async () => ({ refusal: { error: 'no_subscription' } }),
}));

const { onboardingRoutes } = await import('../onboarding.js');
const { chatRoutes } = await import('../chat/route.js');

const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

describe('the introduction, for a guest', () => {
  it('is not open, and its turns and its end are refused', async () => {
    identity.kind = 'guest';
    expect(await (await onboardingRoutes.request('/status')).json()).toEqual({ open: false });
    expect((await onboardingRoutes.request('/chat', json({ messages: [] }))).status).toBe(403);
    expect((await onboardingRoutes.request('/complete', json({}))).status).toBe(403);
    expect(claims.grant).toBe(0);
  });

  it('is never on the house when asked for on the metered route', async () => {
    identity.kind = 'guest';
    claims.house = 0;
    const body = {
      threadId: 't1',
      runId: 'r1',
      messages: [{ id: 'm1', role: 'user', content: 'hello' }],
      tools: [],
      context: [],
      state: {},
      forwardedProps: { mode: 'onboarding' },
    };
    const response = await chatRoutes.request('/http', json(body));
    expect(claims.house).toBe(0);
    expect(response.status).toBe(402);
  });
});

describe('the introduction, for an account', () => {
  it('is open', async () => {
    identity.kind = 'account';
    expect(await (await onboardingRoutes.request('/status')).json()).toEqual({ open: true });
  });
});
