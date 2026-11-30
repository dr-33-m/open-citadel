/**
 * The account, and the only file that talks to Logto.
 *
 * ## Why there is no `LogtoProvider`
 *
 * The documented Expo setup wraps the app in a context whose value flips twice
 * during boot — once when the stored session is read, once when the client
 * reports itself initialised. At the root that is two re-renders of the whole
 * tree for a fact that two cards in Settings care about. `LogtoProvider` is a
 * thin wrapper around `LogtoClient` and nothing else, so the client lives here
 * as a service and its state lives in `stores/account`, which is how every
 * other piece of state in this app is arranged.
 *
 * ## Where the truth is
 *
 * The store is for drawing. Anything making a REQUEST asks this module for a
 * token instead, because the store hydrates asynchronously at launch and a
 * request that read it too early would go out unauthenticated. The client
 * reads its own storage on every call and is always right.
 */
import {
  LogtoClient,
  LogtoNativeClientError,
  Prompt,
  UserScope,
  type LogtoNativeConfig,
} from '@logto/rn';
import { SAMWELL_API_RESOURCE } from 'samwell-shared';

import {
  ACCOUNT_ENABLED,
  ACCOUNT_REDIRECT_URI,
  LOGTO_APP_ID,
  LOGTO_ENDPOINT,
} from '@/constants/logto';
import { isSignInRefused } from '@/utils/sign-in-refused';

/** Which screen the hosted flow opens on. The flow itself is the same one. */
export type AccountEntry = 'sign_in' | 'register';

export type AccountProfile = {
  /** Logto's subject claim. The account's identity everywhere else. */
  sub: string;
  email: string | null;
  name: string | null;
};

/**
 * Thrown for the one failure that is not a failure: the reader opened the
 * browser and closed it again. Callers show nothing for this.
 */
export class AccountCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled.');
    this.name = 'AccountCancelled';
  }
}

const config: LogtoNativeConfig = {
  endpoint: LOGTO_ENDPOINT,
  appId: LOGTO_APP_ID,
  // Email is what the account is identified by in the UI, so it has to be
  // asked for; without this scope the ID token carries a subject and nothing
  // a person would recognise.
  scopes: [UserScope.Email, UserScope.Profile],
  // Asking for a token FOR Samwell Cloud is what makes Logto issue a JWT the
  // server can verify by itself. Without a resource the token is opaque and
  // only Logto can say who it belongs to.
  resources: [SAMWELL_API_RESOURCE],
  /*
   * BOTH of these, and neither one is optional. Dropping either breaks
   * something that does not look related to prompts at all.
   *
   * `Login` forces re-authentication. Without it the SDK's default is
   * `Consent` alone, which reuses a live Logto session — and on Android the
   * flow runs in a Chrome Custom Tab sharing Chrome's cookies, so that
   * session outlives a sign-out that only clears this app's tokens. Sign out,
   * sign in, and you are back in the same account having been asked nothing.
   *
   * `Consent` is what keeps `offline_access`, and therefore the refresh
   * token, and therefore Samwell Cloud. OpenID Connect Core §11 says the
   * server must ignore `offline_access` unless `prompt` contains `consent`,
   * and `node-oidc-provider` enforces it by silently splicing the scope out
   * (`lib/actions/authorization/scopes.js`):
   *
   *     (PARAM_LIST.has('prompt') && !prompts.has('consent'))
   *
   * Note the `PARAM_LIST.has('prompt')` half: sending NO prompt keeps
   * `offline_access`, and sending one without `consent` loses it. So adding
   * `Login` on its own is worse than adding nothing. That is exactly what
   * happened here — sign-in succeeded, the ID token arrived, the account card
   * showed the right email, and every cloud call then failed with "Not
   * authenticated" because `getAccessToken` had no refresh token to spend.
   * Nothing in that chain mentions prompts.
   */
  prompt: [Prompt.Login, Prompt.Consent],
};

let client: LogtoClient | null = null;

/**
 * The client, or null in a build with no Logto configured.
 *
 * Lazy because constructing it touches the secure store, and a build without
 * an account should never pay for one. Every caller here handles the null.
 */
function getClient(): LogtoClient | null {
  if (!ACCOUNT_ENABLED) return null;
  client ??= new LogtoClient(config);
  return client;
}

/**
 * Drops the client, so the next call builds a fresh one.
 *
 * The SDK fetches Logto's discovery document once per client and keeps the
 * promise (`getOidcConfig = once(...)` in `@logto/client`), a REJECTED one
 * included. A single call made while Logto was unreachable therefore broke
 * every token and every sign-in for the life of the process, and TRY AGAIN
 * could not mend it even once Logto was back. The session itself is in the
 * secure store, not the client, so a new client picks it up unchanged.
 */
function forgetClient(): void {
  client = null;
}

/** Turns a closed browser into `AccountCancelled` and rethrows anything else. */
function rethrow(error: unknown): never {
  if (error instanceof LogtoNativeClientError && error.code === 'auth_session_failed') {
    throw new AccountCancelled();
  }
  forgetClient();
  throw error;
}

/**
 * Opens Logto's hosted flow and returns once the browser has come back.
 *
 * `entry` only chooses the first screen. Someone who opened "create account"
 * can still sign in from there, and the other way round, which is why this is
 * one function and not two.
 */
export async function signIn(entry: AccountEntry): Promise<AccountProfile | null> {
  const logto = getClient();
  if (!logto) return null;

  try {
    await logto.signIn({ redirectUri: ACCOUNT_REDIRECT_URI, firstScreen: entry });
  } catch (error) {
    rethrow(error);
  }

  return readProfile();
}

/**
 * Drops the session.
 *
 * Local only, by the SDK's own default: it revokes the tokens and clears
 * storage without opening a browser. Nothing on this device is deleted — the
 * books, highlights and notes are all local and have nothing to do with the
 * account.
 */
export async function signOut(): Promise<void> {
  const logto = getClient();
  if (!logto) return;
  await logto.signOut();
}

/**
 * Is there a session here that can actually be read?
 *
 * `isAuthenticated` decrypts the stored session, and a blob it cannot decrypt
 * throws `Malformed UTF-8 data` rather than answering false. That is still an
 * answer - a session nobody can read is not one anybody is signed in with -
 * and letting it throw took far more down with it than the account.
 *
 * The restore below skipped `configurePurchases`, so the purchases SDK was
 * never started and no plan could be priced for the rest of the session. And
 * `cloudHeaders` calls this before it falls back to the guest token, so a
 * reader who had paid without an account was told the server did not answer,
 * on a request that never left the phone.
 *
 * Nothing is cleared. The blob is harmless once every reader of it treats a
 * failure as "no session", and the next successful sign-in writes over it.
 */
async function hasReadableSession(logto: LogtoClient): Promise<boolean> {
  try {
    return await logto.isAuthenticated();
  } catch (error) {
    if (__DEV__) console.warn('[Account] The stored session could not be read:', error);
    return false;
  }
}

/** Who is signed in, read from the stored ID token. No network. */
export async function readProfile(): Promise<AccountProfile | null> {
  const logto = getClient();
  if (!logto) return null;
  if (!(await hasReadableSession(logto))) return null;

  try {
    const claims = await logto.getIdTokenClaims();
    return {
      sub: claims.sub,
      email: claims.email ?? null,
      name: claims.name ?? null,
    };
  } catch (error) {
    // Same argument as above: claims that cannot be read are not a session.
    if (__DEV__) console.warn('[Account] The stored claims could not be read:', error);
    return null;
  }
}

/**
 * Thrown when there IS a session but no token can be got for Samwell Cloud.
 *
 * Kept apart from "nobody is signed in" because the two look identical from
 * the outside and want opposite things said about them. The usual cause is
 * setup rather than the reader: the API resource named by
 * `SAMWELL_API_RESOURCE` has to exist in the Logto console for Logto to issue
 * a token with that audience, and it is the one step of the setup with no
 * other symptom. Collapsing it into `null` produced the worst possible
 * report — an account card showing your email beside a Samwell insisting you
 * sign in, with nothing to try.
 */
export class AccountTokenUnavailable extends Error {
  constructor(readonly cause: unknown) {
    super('Your account could not be verified for Samwell Cloud.');
    this.name = 'AccountTokenUnavailable';
  }
}

/**
 * Thrown when Logto has refused the session for good (see `isSignInRefused`).
 *
 * By the time this is thrown the session has been cleared from this phone and
 * `onSessionExpired`'s listener has run, so the account already reads as
 * signed out and the reader has been asked to sign in again.
 */
export class SessionExpired extends Error {
  constructor() {
    super('Your sign-in has expired. Sign in again.');
    this.name = 'SessionExpired';
  }
}

let sessionExpired: (() => void) | null = null;

/**
 * Who to tell when a session is refused. The account store, which owns what
 * the app shows about the account; a service cannot import it without a cycle.
 */
export function onSessionExpired(listener: () => void): void {
  sessionExpired = listener;
}

/**
 * Clears a refused session from this phone. Local only: there is nothing left
 * on Logto's side to revoke, and a network call here could only fail.
 */
async function endRefusedSession(logto: LogtoClient): Promise<void> {
  try {
    await logto.clearAllTokens();
  } catch (error) {
    if (__DEV__) console.warn('[Account] Could not clear a refused session:', error);
  }
  sessionExpired?.();
}

/**
 * A token for Samwell Cloud. Null means nobody is signed in.
 *
 * The SDK refreshes an expired one, so this is the call every request makes
 * rather than something cached anywhere: a copy kept here would be a second
 * answer to a question the SDK already owns.
 */
export async function getAccountToken(): Promise<string | null> {
  const logto = getClient();
  if (!logto) return null;
  if (!(await hasReadableSession(logto))) return null;

  try {
    return await logto.getAccessToken(SAMWELL_API_RESOURCE);
  } catch (error) {
    forgetClient();
    if (isSignInRefused(error)) {
      await endRefusedSession(logto);
      throw new SessionExpired();
    }
    if (__DEV__) {
      console.warn(
        `[Account] Signed in, but no access token for ${SAMWELL_API_RESOURCE}. ` +
          'Is that API resource registered in Logto?',
        error,
      );
    }
    throw new AccountTokenUnavailable(error);
  }
}
