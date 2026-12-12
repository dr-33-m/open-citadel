/**
 * What the Connectors page shows and says. Pure, so each state and sentence is
 * tested without a screen.
 */
import { CONNECTORS, CONNECTOR_IDS, type ConnectorId, type ConnectorStatus } from 'samwell-shared';

import type { ConnectorFailure } from '@/services/connectors';

export type ConnectorsView = 'unavailable' | 'signedOut' | 'loading' | 'failed' | 'empty' | 'list';

export function connectorsView({
  built,
  identity,
  count,
  failed,
}: {
  /** This build has Samwell Cloud and accounts at all. */
  built: boolean;
  identity: 'unknown' | 'none' | 'account' | 'guest';
  /** How many connectors came back, or null while none have. */
  count: number | null;
  failed: boolean;
}): ConnectorsView {
  if (!built) return 'unavailable';
  if (identity === 'unknown') return 'loading';
  // A plan held by a phone is not enough: a connection belongs to a person.
  if (identity !== 'account') return 'signedOut';
  // A refresh that fails keeps what is already on screen.
  if (count !== null) return count > 0 ? 'list' : 'empty';
  return failed ? 'failed' : 'loading';
}

/** The line under Apps in Settings: which ones there are, "Buffer, Notion and Readwise". */
export function appsSummary(): string {
  const labels = CONNECTOR_IDS.map((id) => CONNECTORS[id].label);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}` : labels.join('');
}

export type ConnectorCardState = 'available' | 'connecting' | 'on' | 'off' | 'reconnect';

export function cardState(status: ConnectorStatus, connecting: ConnectorId | null): ConnectorCardState {
  if (connecting === status.id) return 'connecting';
  if (!status.connected) return 'available';
  if (status.needsReconnect) return 'reconnect';
  return status.enabled ? 'on' : 'off';
}

export type ConnectorCardData = {
  id: ConnectorId;
  label: string;
  state: ConnectorCardState;
  /** The one line under its name. */
  line: string;
};

export function connectorCard(status: ConnectorStatus, connecting: ConnectorId | null): ConnectorCardData {
  const { label, summary } = CONNECTORS[status.id];
  const state = cardState(status, connecting);
  const line = {
    available: summary,
    connecting: `Waiting for you to allow it on ${label}.`,
    on: 'Connected. Samwell can use it.',
    off: 'Connected, but switched off.',
    reconnect: `${label} stopped letting Samwell in.`,
  }[state];
  return { id: status.id, label, state, line };
}

const POINTS: Record<ConnectorId, string[]> = {
  buffer: [
    'He can read your channels, posts and ideas, and how they did.',
    'He can write posts and ideas. You see each one and say yes first.',
    'You can switch it off or disconnect it here at any time.',
  ],
  notion: [
    'He can search and read the pages you can open.',
    'He can save a note as a new page. You see it and say yes first.',
    'You can switch it off or disconnect it here at any time.',
  ],
  readwise: [
    'He can search your highlights, notes and reading list.',
    'He cannot add, change or delete anything.',
    'You can switch it off or disconnect it here at any time.',
  ],
};

export type ConsentCopy = {
  title: string;
  line: string;
  points: string[];
  /** Where their data goes, said plainly. */
  privacy: string;
  confirmLabel: string;
};

export function consentCopy(id: ConnectorId): ConsentCopy {
  const { label, summary, privacy } = CONNECTORS[id];
  return {
    title: `Connect ${label}`,
    line: summary,
    points: POINTS[id],
    privacy,
    confirmLabel: `CONNECT ${label.toUpperCase()}`,
  };
}

export function disconnectCopy(id: ConnectorId) {
  const { label } = CONNECTORS[id];
  return {
    title: `Disconnect ${label}?`,
    lead: 'Samwell will no longer be able to use',
    subject: label,
    rest: 'until you connect it again. What is already there stays there.',
    confirmLabel: 'DISCONNECT',
  };
}

/** The address the browser came back on: a ticket, or why there is none. */
export function readSignInReturn(url: string): { ticket: string } | { problem: 'denied' | 'failed' } {
  const query = url.split('#')[0]!.split('?')[1] ?? '';
  const params = new Map(
    query.split('&').map((pair) => {
      const [key = '', value = ''] = pair.split('=');
      return [key, value];
    }),
  );
  const ticket = params.get('ticket');
  if (ticket) return { ticket: decodeURIComponent(ticket) };
  return { problem: params.get('error') === 'denied' ? 'denied' : 'failed' };
}

/** Why a connection was not made, in a sentence for a toast. */
export function connectFailedMessage(failure: ConnectorFailure, id: ConnectorId): string {
  const { label } = CONNECTORS[id];
  switch (failure) {
    case 'denied':
      return `${label} was not connected, since access was not allowed.`;
    case 'expired':
      return `That sign-in took too long. Connect ${label} again.`;
    case 'offline':
      return 'Cannot reach Samwell Cloud. Check your connection and try again.';
    case 'signedOut':
      return 'Your sign-in has expired. Sign in again to connect it.';
    case 'providerDown':
      return `${label} is not answering just now. Try again soon.`;
    case 'failed':
      return `${label} could not be connected. Try again.`;
  }
}

export function disconnectedMessage(id: ConnectorId, revoked: boolean): string {
  const { label } = CONNECTORS[id];
  return revoked
    ? `${label} is disconnected.`
    : `${label} is disconnected, but it did not confirm. Remove Open Citadel in ${label}'s settings too.`;
}
