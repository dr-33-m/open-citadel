/**
 * Has Logto turned this session away for good, rather than not been reached?
 *
 * The two look the same from a request's side (no token) and want opposite
 * answers. Not reached is an outage or a phone off the network, and asking
 * again later is right. Refused is a session that can never be spent again,
 * and asking again only repeats the refusal, forever: the reader was left on
 * "Cannot reach Samwell Cloud" with a TRY AGAIN that could never work.
 *
 * - `oidc.invalid_grant` is the token endpoint refusing the refresh token:
 *   expired, revoked, or already spent. Logto rotates refresh tokens, so one
 *   whose answer was lost on the way back (a tunnel dropping mid-request) is
 *   spent on the server while the phone still holds it, and Logto revokes the
 *   whole grant the next time it is offered.
 * - `not_authenticated` is the SDK finding no refresh token to offer at all.
 *
 * Read by name and code rather than `instanceof`, so this stays free of the
 * SDK and its React Native imports, and runs under vitest.
 */
export function isSignInRefused(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  if (error.name === 'LogtoRequestError') return code === 'oidc.invalid_grant';
  if (error.name === 'LogtoClientError') return code === 'not_authenticated';
  return false;
}
