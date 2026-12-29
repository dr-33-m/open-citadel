import React from 'react';
import { Linking } from 'react-native';

import { showToast } from '@/components/toast/toast-provider';
import { CONNECTORS_TOAST } from '@/features/connectors/hooks/use-connectors';
import { NO_MAIL_APP, requestAppUrl } from '@/features/connectors/utils/request-app';

/** Opens a new email to us in the reader's mail app, or says there is none. */
export function useRequestApp() {
  return React.useCallback(() => {
    Linking.openURL(requestAppUrl()).catch(() => showToast({ key: CONNECTORS_TOAST, message: NO_MAIL_APP }));
  }, []);
}
