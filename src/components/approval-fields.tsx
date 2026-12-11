import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { ApprovalField } from '@/services/approval-copy/base';

/**
 * Exactly what is about to be sent somewhere else, a labelled block each, so
 * a yes is a yes to these words and not to a description of them.
 */
export function ApprovalFields({ fields }: { fields: readonly ApprovalField[] }) {
  const tokens = useThemeTokens();
  return (
    <View className="gap-4 border border-border bg-muted p-4">
      {fields.map(({ label, value }) => (
        <View key={label} className="gap-1">
          <ThemedText type="labelSm" color={tokens['--color-muted-foreground']}>
            {label}
          </ThemedText>
          <ThemedText type="bodyMd" selectable>
            {value}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}
