import type { UseQueryOptions } from '@tanstack/react-query';
import type { ConnectorStatus } from 'samwell-shared';

import { connectorKeys } from '@/query-manager/connectors/keys';
import { fetchConnectors } from '@/services/connectors';

type Options<T> = Omit<UseQueryOptions<T, Error>, 'queryKey' | 'queryFn'>;

/**
 * Which connectors there are and how each stands. Changes when the reader acts
 * here (which writes the answer straight in), or when a provider revokes us
 * mid-conversation, so a minute is fresh enough.
 */
export function createConnectorsQueryOptions(accountId: string, options?: Options<ConnectorStatus[]>) {
  return {
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
    ...options,
    queryKey: connectorKeys.status(accountId),
    queryFn: ({ signal }) => fetchConnectors(signal),
  } satisfies UseQueryOptions<ConnectorStatus[], Error>;
}
