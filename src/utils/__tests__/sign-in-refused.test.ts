import { describe, expect, it } from 'vitest';

import { isSignInRefused } from '@/utils/sign-in-refused';

function sdkError(name: string, code: string): Error {
  const error = new Error('from the SDK') as Error & { code: string };
  error.name = name;
  error.code = code;
  return error;
}

describe('isSignInRefused', () => {
  it('is a refresh token Logto will not take', () => {
    expect(isSignInRefused(sdkError('LogtoRequestError', 'oidc.invalid_grant'))).toBe(true);
  });

  it('is a session with no refresh token to offer', () => {
    expect(isSignInRefused(sdkError('LogtoClientError', 'not_authenticated'))).toBe(true);
  });

  it('is not Logto being out of reach', () => {
    expect(isSignInRefused(new TypeError('Network request failed'))).toBe(false);
    expect(isSignInRefused(sdkError('LogtoError', 'unexpected_response_error'))).toBe(false);
    expect(isSignInRefused(new SyntaxError('Unexpected token <'))).toBe(false);
  });

  it('is not a setup fault, which signing in again would not mend', () => {
    expect(isSignInRefused(sdkError('LogtoRequestError', 'oidc.invalid_target'))).toBe(false);
  });

  it('is not anything that is not an error', () => {
    expect(isSignInRefused(undefined)).toBe(false);
    expect(isSignInRefused({ name: 'LogtoRequestError', code: 'oidc.invalid_grant' })).toBe(false);
  });
});
