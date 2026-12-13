import React from 'react';

import { ConfirmRemoveSheet } from '@/components/confirm-remove-sheet';
import { ConnectorConsentSheet } from '@/features/connectors/components/connector-consent-sheet';
import { ConnectorList } from '@/features/connectors/components/connector-list';
import { ConnectorsNotice } from '@/features/connectors/components/connectors-notice';
import { ConnectorsSkeleton } from '@/features/connectors/components/connectors-skeleton';
import { useConnectorsPane } from '@/features/connectors/hooks/use-connectors-pane';

/**
 * The Connectors page of Settings. A container, so a switch moving redraws
 * this page and not the Settings screen round it.
 */
export function ConnectorsPane({ onRequestAccount }: { onRequestAccount: () => void }) {
  const { view, retry, retrying, list, consent, removal } = useConnectorsPane();

  if (view === 'loading') return <ConnectorsSkeleton />;
  if (view !== 'list') {
    return <ConnectorsNotice notice={view} retrying={retrying} onSignIn={onRequestAccount} onRetry={retry} />;
  }
  return (
    <>
      <ConnectorList {...list} />
      <ConnectorConsentSheet {...consent} />
      <ConfirmRemoveSheet {...removal} compact />
    </>
  );
}
