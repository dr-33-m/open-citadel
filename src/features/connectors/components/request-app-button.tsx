import React from 'react';
import { View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Mail } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

/** After the list: a way to ask for an app that is not there. */
export function RequestAppButton({ onPress }: { onPress: () => void }) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];

  return (
    <View className="items-start gap-2 pt-2">
      <ThemedText type="bodySm" color={muted}>
        Suggest an app you want to use with Samwell.
      </ThemedText>
      <ActionButton icon={Mail} tint={tokens['--color-primary']} label="REQUEST AN APP" onPress={onPress} />
    </View>
  );
}
