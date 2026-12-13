import { HTTPException } from 'hono/http-exception';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The small model calls (a title, tags, a takeaway) are the house's money, so
 * they are for somebody with a plan and are rated per account.
 */
const { entitlement } = vi.hoisted(() => ({ entitlement: { plan: null as string | null } }));

vi.mock('../billing.js', () => ({
  readEntitlement: vi.fn(async () => (entitlement.plan ? { plan: entitlement.plan } : null)),
}));

const { admitUtilityCall } = await import('../utility-admission.js');

async function refusal(promise: Promise<void>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HTTPException) return { status: error.status, body: await error.getResponse().json() };
    throw error;
  }
  return null;
}

describe('admitUtilityCall', () => {
  beforeEach(() => {
    entitlement.plan = null;
  });

  it('refuses an account with no plan', async () => {
    const got = await refusal(admitUtilityCall('account:free'));
    expect(got).toEqual({ status: 402, body: expect.objectContaining({ error: 'no_subscription' }) });
  });

  it('lets an account with a plan through', async () => {
    entitlement.plan = 'maester';
    expect(await refusal(admitUtilityCall('account:paid'))).toBeNull();
  });

  it('rates an account, and counts each account on its own', async () => {
    entitlement.plan = 'maester';
    for (let i = 0; i < 30; i += 1) expect(await refusal(admitUtilityCall('account:busy'))).toBeNull();
    const got = await refusal(admitUtilityCall('account:busy'));
    expect(got?.status).toBe(429);
    expect(await refusal(admitUtilityCall('account:quiet'))).toBeNull();
  });
});
