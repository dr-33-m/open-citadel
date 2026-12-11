import { useMutation } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { CONNECTORS, type ConnectorId, type ConnectorStatus } from 'samwell-shared';

import { showToast } from '@/components/toast/toast-provider';
import { CONNECTORS_TOAST } from '@/features/connectors/hooks/use-connectors';
import { connectFailedMessage, readSignInReturn } from '@/features/connectors/utils/connector-view';
import {
  CONNECTOR_RETURN_URL,
  ConnectorRequestError,
  finishConnector,
  startConnector,
} from '@/services/connectors';
import { haptics } from '@/utils/haptics';

/** Null when they closed the page, which is a change of mind and not a failure. */
async function signIn(id: ConnectorId): Promise<ConnectorStatus[] | null> {
  const url = await startConnector(id);
  const result = await WebBrowser.openAuthSessionAsync(url, CONNECTOR_RETURN_URL);
  if (result.type !== 'success') return null;
  const back = readSignInReturn(result.url);
  if ('problem' in back) throw new ConnectorRequestError(back.problem);
  return finishConnector(back.ticket);
}

/** Connecting one: the server's address, the browser sheet, and the ticket handed back. */
export function useConnectFlow(onConnected: (connectors: ConnectorStatus[]) => void) {
  const mutation = useMutation({
    mutationFn: signIn,
    onSuccess: (connectors, id) => {
      if (!connectors) return;
      onConnected(connectors);
      haptics.commit();
      showToast({ key: CONNECTORS_TOAST, message: `${CONNECTORS[id].label} is connected.` });
    },
    onError: (error, id) => {
      haptics.warn();
      const failure = error instanceof ConnectorRequestError ? error.failure : 'failed';
      showToast({ key: CONNECTORS_TOAST, message: connectFailedMessage(failure, id) });
    },
  });

  return {
    connect: mutation.mutate,
    /** The one being connected, so a second press cannot start another. */
    connecting: mutation.isPending ? (mutation.variables ?? null) : null,
  };
}
