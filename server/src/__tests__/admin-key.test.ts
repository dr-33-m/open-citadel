import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { requireAdminKey } from '../http-helpers.js';

/*
 * The admin key is reachable from the internet and checked by comparison, so
 * what is under test is that a wrong one is refused, a right one is not
 * mistaken for a wrong one, and that guessing cannot go on for ever.
 */
const KEY = 'k'.repeat(48);

function app() {
  const routes = new Hono();
  routes.onError((error, c) => (error instanceof HTTPException ? error.getResponse() : c.text('error', 500)));
  routes.get('/admin', (c) => {
    requireAdminKey(c);
    return c.json({ ok: true });
  });
  return routes;
}

const call = (routes: Hono, from: string, key?: string) =>
  routes.request('/admin', {
    headers: { 'x-forwarded-for': from, ...(key === undefined ? {} : { 'x-admin-key': key }) },
  });

describe('requireAdminKey', () => {
  const saved = process.env.ADMIN_API_KEY;
  beforeEach(() => {
    process.env.ADMIN_API_KEY = KEY;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = saved;
  });

  it('lets the right key through', async () => {
    expect((await call(app(), '10.0.0.1', KEY)).status).toBe(200);
  });

  it('refuses a missing, a wrong and a nearly right key', async () => {
    const routes = app();
    expect((await call(routes, '10.0.0.2')).status).toBe(401);
    expect((await call(routes, '10.0.0.2', 'wrong')).status).toBe(401);
    expect((await call(routes, '10.0.0.2', KEY.slice(0, -1))).status).toBe(401);
    expect((await call(routes, '10.0.0.2', `${KEY}k`)).status).toBe(401);
  });

  it('says so when no key is configured, rather than letting anything in', async () => {
    delete process.env.ADMIN_API_KEY;
    expect((await call(app(), '10.0.0.3', 'anything')).status).toBe(500);
  });

  it('stops a caller that keeps asking, even with the right key', async () => {
    const routes = app();
    for (let i = 0; i < 30; i += 1) await call(routes, '10.0.0.4', `guess-${i}`);
    expect((await call(routes, '10.0.0.4', 'guess-30')).status).toBe(429);
    expect((await call(routes, '10.0.0.4', KEY)).status).toBe(429);
  });

  it('counts each caller on its own', async () => {
    const routes = app();
    for (let i = 0; i < 31; i += 1) await call(routes, '10.0.0.5', `guess-${i}`);
    expect((await call(routes, '10.0.0.6', KEY)).status).toBe(200);
  });
});
