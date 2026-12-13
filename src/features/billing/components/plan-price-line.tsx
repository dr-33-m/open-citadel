import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Shimmer } from '@/components/ui/shimmer';
import { Touchable } from '@/components/ui/touchable';
import { PlanOfferFailed } from '@/features/billing/components/plan-offer-failed';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface PlanPriceLineProps {
  /**
   * The store's own price string, localised and authoritative, or null until
   * the store has answered. Never a price this app made up.
   */
  price: string | null;
  /** The store would not give its prices: the way to ask again takes the line's place. */
  failed: boolean;
  onRetry: () => void;
  /** Shows the rest of what the price buys. */
  onIncluded: () => void;
}

/** "$6 a month, all included", the price the largest figure on the screen. */
export function PlanPriceLine({ price, failed, onRetry, onIncluded }: PlanPriceLineProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];
  if (failed) return <PlanOfferFailed onRetry={onRetry} />;

  return (
    <View className="flex-row items-center justify-center gap-1.5">
      {price ? (
        <ThemedText type="headlineLg">{price}</ThemedText>
      ) : (
        // Waiting on the store rather than inventing a number. Sized to a
        // short price so nothing moves when the real one lands.
        <Shimmer as="view">
          <View className="h-9 w-12 bg-muted" />
        </Shimmer>
      )}
      <ThemedText type="bodySm" color={muted}>
        a month,
      </ThemedText>
      <Touchable
        className="min-h-11 justify-center"
        onPress={onIncluded}
        haptic="select"
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="All included. See everything"
      >
        <ThemedText type="bodySm" color={tokens['--color-primary']} className="underline">
          all included
        </ThemedText>
      </Touchable>
    </View>
  );
}
