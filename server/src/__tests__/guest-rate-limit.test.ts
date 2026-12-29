import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { guestRoutes } from '../guest-routes.js';

/*
 * Nobody is signed in on the guest routes, so a caller is counted by where it
 * comes from. Guest access is not configured in this test, which is answered
 * after the count, so what is checked is only that the count is there.
 */
const app = new Hono().route('/account', guestRoutes);
const post = (path: string, from: string) =>
  app.request(`/account${path}`, { method: 'POST', headers: { 'x-forwarded-for': from }, body: '{}' });

describe('the guest routes', () => {
  it('stop a caller that keeps registering or asking for tokens', async () => {
    for (let i = 0; i < 60; i += 1) expect((await post('/guest', '10.1.0.1')).status).not.toBe(429);
    expect((await post('/guest', '10.1.0.1')).status).toBe(429);
    // The token route is counted separately from registering, and a caller on its own is untouched.
    expect((await post('/guest/token', '10.1.0.2')).status).not.toBe(429);
  });

  it('read no more than an id and a secret could need', async () => {
    const body = 'x'.repeat(10_000);
    for (const path of ['/guest', '/guest/token']) {
      const headers = { 'x-forwarded-for': '10.1.0.9', 'content-length': String(body.length) };
      expect((await app.request(`/account${path}`, { method: 'POST', headers, body })).status).toBe(413);
    }
  });
});
