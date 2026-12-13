import React from 'react';
import type { ConnectorId } from 'samwell-shared';

import { showToast } from '@/components/toast/toast-provider';
import { ACCOUNT_ENABLED } from '@/constants/logto';
import { SAMWELL_CLOUD_BASE_URL } from '@/constants/samwell-cloud';
import { useConnectFlow } from '@/features/connectors/hooks/use-connect-flow';
import { CONNECTORS_TOAST, useConnectors } from '@/features/connectors/hooks/use-connectors';
import { useRequestApp } from '@/features/connectors/hooks/use-request-app';
import {
  connectorCard,
  connectorsView,
  consentCopy,
  disconnectCopy,
} from '@/features/connectors/utils/connector-view';
import { useCloudIdentity } from '@/hooks/use-cloud-identity';

/** A sheet about one connector, which keeps its words while it slides away. */
function useConnectorSheet() {
  const [state, setState] = React.useState<{ id: ConnectorId | null; visible: boolean }>({
    id: null,
    visible: false,
  });
  const open = React.useCallback((id: ConnectorId) => setState({ id, visible: true }), []);
  const close = React.useCallback(() => setState((current) => ({ ...current, visible: false })), []);
  return { ...state, open, close };
}

/** The Connectors page: which state it is in, its cards, and its two sheets. */
export function useConnectorsPane() {
  const identity = useCloudIdentity();
  const accountId = identity.kind === 'account' ? identity.id : null;
  const { query, put, toggle, disconnect } = useConnectors(accountId);
  const { connect, connecting } = useConnectFlow(put);
  const consent = useConnectorSheet();
  const removal = useConnectorSheet();
  const request = useRequestApp();

  const view = connectorsView({
    built: ACCOUNT_ENABLED && SAMWELL_CLOUD_BASE_URL.length > 0,
    identity: identity.kind,
    count: query.data?.length ?? null,
    failed: query.isError,
  });

  React.useEffect(() => {
    if (query.isError) showToast({ key: CONNECTORS_TOAST, message: 'Your apps did not load.' });
  }, [query.isError]);

  const cards = (query.data ?? []).map((status) => connectorCard(status, connecting));
  const retry = React.useCallback(() => void query.refetch(), [query]);
  const onToggle = React.useCallback(
    (id: ConnectorId, enabled: boolean) => toggle({ id, enabled }),
    [toggle],
  );
  const onConsent = () => {
    consent.close();
    if (consent.id) connect(consent.id);
  };
  const onDisconnect = () => {
    if (removal.id) disconnect(removal.id);
  };

  return {
    view,
    retry,
    retrying: query.isFetching,
    list: { cards, busy: connecting !== null, onConnect: consent.open, onToggle, onDisconnect: removal.open, onRequest: request },
    consent: {
      visible: consent.visible,
      copy: consent.id ? consentCopy(consent.id) : null,
      onClose: consent.close,
      onConnect: onConsent,
    },
    removal: {
      visible: removal.visible,
      copy: removal.id ? disconnectCopy(removal.id) : null,
      onClose: removal.close,
      onConfirm: onDisconnect,
    },
  };
}
