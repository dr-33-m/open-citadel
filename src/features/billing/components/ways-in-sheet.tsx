import React from 'react';
import { View } from 'react-native';

import { FitSheet } from '@/components/fit-sheet';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/constants/theme';
import { PlanWaysIn, type PlanWaysInProps } from '@/features/billing/components/plan-ways-in';

const CONTENT = { paddingHorizontal: spacing[6], paddingVertical: spacing[4] };

/**
 * The ways into a plan that are not buying one, behind the paywall's RESTORE
 * link: a purchase made before, an account that holds one, an insider code.
 */
export function WaysInSheet({ visible, onClose, ...ways }: PlanWaysInProps & { visible: boolean; onClose: () => void }) {
  // One sheet at a time: this one leaves before sign-in or the code sheet arrives.
  const then = (act?: () => void) =>
    act
      ? () => {
          onClose();
          act();
        }
      : undefined;

  return (
    <FitSheet
      visible={visible}
      onClose={onClose}
      stackBehavior="push"
      header={
        <View className="px-6 pb-2">
          <ThemedText type="headlineSm">Restore</ThemedText>
        </View>
      }
      contentStyle={CONTENT}
    >
      <PlanWaysIn {...ways} onAccount={then(ways.onAccount)} onInsiderCode={then(ways.onInsiderCode)} />
    </FitSheet>
  );
}
