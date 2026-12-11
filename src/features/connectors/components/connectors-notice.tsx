import React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CircleAlert, Plug, User, type LucideIcon } from '@/components/icons';
import { StageGlyph } from '@/components/stage/stage-glyph';
import { StageHeading } from '@/components/stage/stage-heading';
import { GoldButton } from '@/components/ui/gold-button';
import { revealIn } from '@/constants/theme';
import type { ConnectorsView } from '@/features/connectors/utils/connector-view';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

type Notice = Exclude<ConnectorsView, 'loading' | 'list'>;

const NOTICES: Record<Notice, { icon: LucideIcon; title: string; line: string; action?: string }> = {
  signedOut: {
    icon: User,
    title: 'Sign in to connect',
    line: 'Connectors belong to your account, on every plan.',
    action: 'SIGN IN',
  },
  failed: {
    icon: CircleAlert,
    title: 'Could not load',
    line: 'Check your connection and try again.',
    action: 'TRY AGAIN',
  },
  empty: { icon: Plug, title: 'No connectors yet', line: 'There are none to connect just now.' },
  unavailable: { icon: Plug, title: 'Not in this build', line: 'This copy of Open Citadel has no Samwell Cloud.' },
};

type ConnectorsNoticeProps = {
  notice: Notice;
  /** TRY AGAIN has been pressed and the answer is not back. */
  retrying: boolean;
  onSignIn: () => void;
  onRetry: () => void;
};

/** The page when there is no list to show: why, and the way on if there is one. */
export function ConnectorsNotice({ notice, retrying, onSignIn, onRetry }: ConnectorsNoticeProps) {
  const tokens = useThemeTokens();
  const { icon, title, line, action } = NOTICES[notice];
  const onAction = notice === 'signedOut' ? onSignIn : onRetry;

  return (
    <View className="items-center gap-8 py-12">
      <StageGlyph icon={icon} color={tokens['--color-muted-foreground']} />
      <StageHeading title={title} subtitle={line} />
      {action ? (
        <Animated.View entering={revealIn(2)}>
          <GoldButton label={action} onPress={onAction} loading={notice === 'failed' && retrying} />
        </Animated.View>
      ) : null}
    </View>
  );
}
