/**
 * Talking to the server about connectors. The server signs in to each one and
 * keeps its tokens; the phone only ever holds a one-time ticket.
 */
import { CONNECTOR_RETURN_PATH, type ConnectorId, type ConnectorStatus } from 'samwell-shared';

import { ACCOUNT_REDIRECT_URI } from '@/constants/logto';
import { SAMWELL_CLOUD_BASE_URL } from '@/constants/samwell-cloud';
import { NotSignedIn, cloudHeaders } from '@/services/cloud-identity';

/** This build's URL scheme, read off the account's redirect so it is worked out once. */
const RETURN_SCHEME = ACCOUNT_REDIRECT_URI.split(':')[0]!;

/** Where the sign-in comes back to, which the browser sheet watches for. */
export const CONNECTOR_RETURN_URL = `${RETURN_SCHEME}://${CONNECTOR_RETURN_PATH}`;

export type ConnectorFailure =
  | 'offline'
  | 'signedOut'
  /** The sign-in took too long, or was finished somewhere else. */
  | 'expired'
  /** They said no on the provider's page. */
  | 'denied'
  /** The provider is not answering. */
  | 'providerDown'
  | 'failed';

export class ConnectorRequestError extends Error {
  constructor(readonly failure: ConnectorFailure) {
    super(`Connectors request failed: ${failure}`);
    this.name = 'ConnectorRequestError';
  }
}

/** Long enough for the server to ask the provider something inside it. */
const REQUEST_TIMEOUT_MS = 30_000;

function failureOf(status: number, error: unknown): ConnectorFailure {
  if (error === 'sign_in_expired') return 'expired';
  if (error === 'provider_unavailable') return 'providerDown';
  if (status === 401 || status === 403) return 'signedOut';
  return 'failed';
}

async function request<T>(
  path: string,
  { method = 'GET', body, signal }: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  // A controller and a timer, as everywhere here: Hermes has neither
  // `AbortSignal.timeout` nor `AbortSignal.any`.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  let response: Response;
  let answer: (T & { error?: unknown }) | null;
  try {
    response = await fetch(`${SAMWELL_CLOUD_BASE_URL}/connectors${path}`, {
      method,
      headers: await cloudHeaders(body ? { 'Content-Type': 'application/json' } : undefined),
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    // Read inside the same deadline: a body that stalls after its headers
    // would otherwise wait for ever.
    answer = (await response.json().catch(() => null)) as (T & { error?: unknown }) | null;
  } catch (error) {
    throw new ConnectorRequestError(error instanceof NotSignedIn ? 'signedOut' : 'offline');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  if (!response.ok || !answer) throw new ConnectorRequestError(failureOf(response.status, answer?.error));
  return answer;
}

type Listed = { connectors: ConnectorStatus[] };

export async function fetchConnectors(signal?: AbortSignal): Promise<ConnectorStatus[]> {
  return (await request<Listed>('', { signal })).connectors;
}

/** The address to open in the browser. */
export async function startConnector(id: ConnectorId): Promise<string> {
  const body = { returnScheme: RETURN_SCHEME };
  return (await request<{ url: string }>(`/${id}/start`, { method: 'POST', body })).url;
}

/** Hands back the ticket the browser came home with. Only now is it connected. */
export async function finishConnector(ticket: string): Promise<ConnectorStatus[]> {
  return (await request<Listed>('/finish', { method: 'POST', body: { ticket } })).connectors;
}

export async function setConnectorEnabled(id: ConnectorId, enabled: boolean): Promise<ConnectorStatus[]> {
  return (await request<Listed>(`/${id}`, { method: 'PATCH', body: { enabled } })).connectors;
}

/** `revoked` is false when the provider did not confirm that it let go. */
export async function disconnectConnector(id: ConnectorId): Promise<Listed & { revoked: boolean }> {
  return request<Listed & { revoked: boolean }>(`/${id}`, { method: 'DELETE' });
}
