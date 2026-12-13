import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React from 'react';
import type { ConnectorId, ConnectorStatus } from 'samwell-shared';

import { showToast } from '@/components/toast/toast-provider';
import { disconnectedMessage } from '@/features/connectors/utils/connector-view';
import { connectorKeys, createConnectorsQueryOptions } from '@/query-manager/connectors';
import { disconnectConnector, setConnectorEnabled } from '@/services/connectors';
import { haptics } from '@/utils/haptics';

/** One toast at a time for this page: a second failure writes over the first. */
export const CONNECTORS_TOAST = 'connectors';

/**
 * The account's connectors, and the two things that change one already made:
 * switching it off and disconnecting it. Every answer from the server is the
 * whole list, written straight into the cache.
 */
export function useConnectors(accountId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery(createConnectorsQueryOptions(accountId ?? '', { enabled: accountId !== null }));
  const key = React.useMemo(() => connectorKeys.status(accountId ?? ''), [accountId]);
  const put = React.useCallback(
    (connectors: ConnectorStatus[]) => queryClient.setQueryData(key, connectors),
    [key, queryClient],
  );

  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: ConnectorId; enabled: boolean }) => setConnectorEnabled(id, enabled),
    // The switch moves on the press; the server's answer confirms it or puts it back.
    onMutate: async ({ id, enabled }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<ConnectorStatus[]>(key);
      queryClient.setQueryData<ConnectorStatus[]>(key, (list) =>
        list?.map((one) => (one.id === id ? { ...one, enabled } : one)),
      );
      return { before };
    },
    onSuccess: put,
    onError: (_error, _change, context) => {
      if (context?.before) put(context.before);
      haptics.warn();
      showToast({ key: CONNECTORS_TOAST, message: 'That did not save. Try again.' });
    },
  });

  const disconnect = useMutation({
    mutationFn: (id: ConnectorId) => disconnectConnector(id),
    onSuccess: ({ connectors, revoked }, id) => {
      put(connectors);
      showToast({ key: CONNECTORS_TOAST, message: disconnectedMessage(id, revoked), persistent: !revoked });
    },
    onError: () => {
      haptics.warn();
      showToast({ key: CONNECTORS_TOAST, message: 'It could not be disconnected. Try again.' });
    },
  });

  return { query, put, toggle: toggle.mutate, disconnect: disconnect.mutate };
}
