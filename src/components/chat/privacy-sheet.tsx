import React from 'react';

import { InfoSheet } from '@/components/info-sheet';
import { PRIVACY_INFO } from '@/features/chat/utils/privacy-copy';

export interface PrivacySheetProps {
  visible: boolean;
  onClose: () => void;
}

/** What the green shield on a cloud reply opens (`PrivacyButton`). One per conversation. */
export function PrivacySheet({ visible, onClose }: PrivacySheetProps) {
  return <InfoSheet visible={visible} onClose={onClose} info={PRIVACY_INFO} />;
}
