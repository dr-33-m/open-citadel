import { describe, expect, it } from 'vitest';

import { NO_MAIL_APP, REQUEST_APP_EMAIL, requestAppUrl } from '../request-app';

describe('asking for an app', () => {
  it('opens an email to us, with a subject and lines to fill in', () => {
    const url = new URL(requestAppUrl());
    expect(url.protocol).toBe('mailto:');
    expect(decodeURIComponent(url.pathname)).toBe(REQUEST_APP_EMAIL);
    expect(url.searchParams.get('subject')).toBe('Request an app for Open Citadel');
    expect(url.searchParams.get('body')).toContain("(the app's name)");
    expect(url.searchParams.get('body')).toContain('What I would use it for');
  });

  it('puts nothing about the reader in it', () => {
    const body = new URL(requestAppUrl()).searchParams.get('body')!;
    expect(body).not.toMatch(/@|https?:|account|device|version/i);
  });

  it('says where to write when there is no mail app, with no em dash', () => {
    expect(NO_MAIL_APP).toContain(REQUEST_APP_EMAIL);
    expect(NO_MAIL_APP).not.toContain('—');
  });
});
