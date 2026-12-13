import React from 'react';
import { View } from 'react-native';

import { FitSheet } from '@/components/fit-sheet';
import { Check, Lock } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { GoldButton } from '@/components/ui/gold-button';
import { Touchable } from '@/components/ui/touchable';
import type { ConsentCopy } from '@/features/connectors/utils/connector-view';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

type ConnectorConsentSheetProps = {
  visible: boolean;
  /** Null before it has ever been opened; kept while it slides away. */
  copy: ConsentCopy | null;
  onClose: () => void;
  onConnect: () => void;
};

/**
 * Asked before the browser opens: what Samwell will be able to do, and where
 * what he sends ends up. The one place that says a connector keeps what it is
 * given, unlike his brains.
 */
export function ConnectorConsentSheet({ visible, copy, onClose, onConnect }: ConnectorConsentSheetProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];

  const header = (
    <View className="gap-2 px-6 pb-6">
      <ThemedText type="headlineSm">{copy?.title ?? ''}</ThemedText>
      <ThemedText type="bodySm" color={muted}>
        {copy?.line ?? ''}
      </ThemedText>
    </View>
  );

  const footer = (
    <View className="gap-2 px-6 pt-2">
      <GoldButton label={copy?.confirmLabel ?? ''} onPress={onConnect} />
      <Touchable className="items-center py-3" onPress={onClose} accessibilityRole="button">
        <ThemedText type="labelSm" color={muted}>
          NOT NOW
        </ThemedText>
      </Touchable>
    </View>
  );

  return (
    <FitSheet visible={visible} onClose={onClose} header={header} footer={footer}>
      <View className="gap-4 px-6 pb-4">
        {copy?.points.map((point) => (
          <View key={point} className="flex-row gap-3">
            <View className="pt-0.5">
              <Check size={16} color={tokens['--color-primary']} />
            </View>
            <ThemedText type="bodySm" className="flex-1">
              {point}
            </ThemedText>
          </View>
        ))}
        <Card className="flex-row gap-3 p-4">
          <View className="pt-0.5">
            <Lock size={16} color={muted} />
          </View>
          <ThemedText type="bodySm" className="flex-1">
            {copy?.privacy ?? ''}
          </ThemedText>
        </Card>
      </View>
    </FitSheet>
  );
}
