/**
 * Which connectors a turn gets: the reader's own, connected and switched on.
 * Signed-in accounts only, on every plan, and never during the introduction.
 */
import type { ConnectorId } from 'samwell-shared';

import type { Identity } from '../identity.js';
import type { SamwellMode } from '../chat/request.js';
import { availableConnectors } from './config.js';
import { connectorStore } from './default-store.js';

export async function connectorsForTurn(identity: Identity, mode: SamwellMode): Promise<ConnectorId[]> {
  if (identity.kind !== 'account' || mode === 'onboarding') return [];
  const available = availableConnectors();
  if (available.length === 0) return [];
  try {
    const connections = await connectorStore.connections(identity.id);
    return available.filter((id) => connections.some((one) => one.connectorId === id && one.enabled));
  } catch (error) {
    // A turn without connectors beats no turn.
    console.error(`[Connectors] Could not read connections: ${error instanceof Error ? error.message : 'unknown'}`);
    return [];
  }
}
