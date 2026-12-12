import { CONNECTORS, CONNECTOR_IDS } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { PANE_TITLES } from '@/features/settings/utils/panes';

import {
  appsSummary,
  cardState,
  connectFailedMessage,
  connectorCard,
  connectorsView,
  consentCopy,
  disconnectCopy,
  disconnectedMessage,
  readSignInReturn,
} from '../connector-view';

const status = (over = {}) => ({
  id: 'buffer' as const,
  connected: true,
  enabled: true,
  needsReconnect: false,
  ...over,
});

describe('which page to draw', () => {
  const base = { built: true, identity: 'account' as const, count: 1, failed: false };

  it('draws each state', () => {
    expect(connectorsView(base)).toBe('list');
    expect(connectorsView({ ...base, count: 0 })).toBe('empty');
    expect(connectorsView({ ...base, count: null })).toBe('loading');
    expect(connectorsView({ ...base, count: null, failed: true })).toBe('failed');
    expect(connectorsView({ ...base, identity: 'unknown' })).toBe('loading');
    expect(connectorsView({ ...base, identity: 'none' })).toBe('signedOut');
    expect(connectorsView({ ...base, identity: 'guest' })).toBe('signedOut');
    expect(connectorsView({ ...base, built: false })).toBe('unavailable');
  });

  it('keeps the list when a refresh fails', () => {
    expect(connectorsView({ ...base, failed: true })).toBe('list');
  });
});

describe('how a card stands', () => {
  it('draws each state', () => {
    expect(cardState(status({ connected: false }), null)).toBe('available');
    expect(cardState(status({ connected: false }), 'buffer')).toBe('connecting');
    expect(cardState(status(), null)).toBe('on');
    expect(cardState(status({ enabled: false }), null)).toBe('off');
    expect(cardState(status({ needsReconnect: true }), null)).toBe('reconnect');
  });

  it('says what it does until it is connected, then how it stands', () => {
    expect(connectorCard(status({ connected: false }), null).line).toBe(CONNECTORS.buffer.summary);
    expect(connectorCard(status({ needsReconnect: true }), null).line).toContain('stopped letting Samwell in');
  });
});

describe('Apps in Settings', () => {
  it('is called Apps, and names the ones there are', () => {
    expect(PANE_TITLES.connectors).toBe('Apps');
    expect(appsSummary()).toBe('Buffer, Notion and Readwise');
  });

  it('says apps and linking, not connectors, wherever a reader reads', () => {
    for (const id of CONNECTOR_IDS) {
      const words = JSON.stringify([consentCopy(id), disconnectCopy(id), connectorCard({ ...status(), id }, null)]);
      expect(words).not.toMatch(/connectors/i);
    }
  });
});

describe('what is said before connecting', () => {
  it('says plainly that the data leaves, and who keeps it', () => {
    expect(consentCopy('buffer').privacy).toBe(
      "Samwell's thinking stays private. What he sends to Buffer is kept by Buffer.",
    );
    expect(consentCopy('notion').privacy).toContain('kept by Notion');
    expect(consentCopy('readwise').privacy).toContain('kept by Readwise');
  });

  it('uses no em dashes anywhere a reader looks', () => {
    for (const id of CONNECTOR_IDS) {
      const words = JSON.stringify([
        consentCopy(id),
        disconnectCopy(id),
        connectorCard({ ...status(), id }, null),
        disconnectedMessage(id, false),
        CONNECTORS[id].summary,
      ]);
      expect(words).not.toContain('—');
    }
  });
});

describe('coming back from the browser', () => {
  it('reads the ticket', () => {
    expect(readSignInReturn('opencitadel://callback/connectors?connector=buffer&ticket=ab_c-1')).toEqual({
      ticket: 'ab_c-1',
    });
  });

  it('tells a no from a failure', () => {
    expect(readSignInReturn('opencitadel://callback/connectors?connector=buffer&error=denied')).toEqual({
      problem: 'denied',
    });
    expect(readSignInReturn('opencitadel://callback/connectors?error=failed')).toEqual({ problem: 'failed' });
    expect(readSignInReturn('opencitadel://callback/connectors')).toEqual({ problem: 'failed' });
  });

  it('has a sentence for every way it can go wrong', () => {
    for (const failure of ['offline', 'signedOut', 'expired', 'denied', 'providerDown', 'failed'] as const) {
      expect(connectFailedMessage(failure, 'buffer').length).toBeGreaterThan(10);
    }
  });
});
