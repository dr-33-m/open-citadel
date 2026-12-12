import React from 'react';
import { View, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import type { UsageSummary } from '@/features/billing/utils/usage-summary';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

function Tile({ value, label }: { value: string; label: string }) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  return (
    <Card className="flex-1 p-3">
      <ThemedText type="headlineLg" style={TABULAR}>
        {value}
      </ThemedText>
      <ThemedText type="bodySm" color={muted}>
        {label}
      </ThemedText>
    </Card>
  );
}

/** What is left, as things a reader can picture. "or", because it is one balance. */
export function UsageEnough({ messages, listening }: NonNullable<UsageSummary['enough']>) {
  const muted = useThemeTokens()['--color-muted-foreground'];

  return (
    <View className="gap-2">
      <ThemedText type="labelSm" color={muted}>
        WHAT IS LEFT GETS YOU ABOUT
      </ThemedText>
      <View className="flex-row items-center gap-3">
        <Tile value={messages} label="messages" />
        {listening ? (
          <>
            <ThemedText type="bodySm" color={muted}>
              or
            </ThemedText>
            <Tile value={listening.value} label={`${listening.unit} of listening`} />
          </>
        ) : null}
      </View>
    </View>
  );
}
