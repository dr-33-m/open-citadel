import React from 'react';
import { View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Headphones } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { GoldButton, type ButtonMark } from '@/components/ui/gold-button';
import { Touchable } from '@/components/ui/touchable';
import { SubscriptionLegalLinks } from '@/features/billing/components/subscription-legal-links';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface PlanCommitProps {
  /** The one gold button, or null where there is nothing to buy. */
  action: {
    label: string;
    accessibilityLabel: string;
    icon: ButtonMark;
    loading: boolean;
    disabled: boolean;
    onPress: () => void;
  } | null;
  note: string | null;
  /** What is charged and how often. */
  terms: string | null;
  dismiss: { label: string; onPress: () => void } | null;
  /** Hear the voices first, beside the button as its equal. */
  sample?: { onPress: () => void; disabled: boolean } | null;
}

/**
 * The foot of the paywall: the button, what it charges and how it renews, the
 * way out, and the legal links.
 *
 * One block, pinned under whatever scrolls, so the price, the renewal terms
 * and the links are always on screen with the button that buys (App Review
 * 3.1.2, and Play's disclosure rule).
 */
export function PlanCommit({ action, note, terms, dismiss, sample = null }: PlanCommitProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];

  return (
    <View className="gap-2">
      {note ? (
        <ThemedText type="bodySm" color={muted} className="text-center">
          {note}
        </ThemedText>
      ) : null}
      {action ? (
        <View className="flex-row gap-3">
          {sample ? (
            <ActionButton
              icon={Headphones}
              label="HEAR SAMPLES"
              tint={tokens['--color-primary']}
              centered
              className="h-10 flex-1"
              disabled={sample.disabled}
              onPress={sample.onPress}
            />
          ) : null}
          <View className="flex-1">
            <GoldButton {...action} size="compact" />
          </View>
        </View>
      ) : null}
      {terms ? (
        <ThemedText type="bodySm" color={muted} className="text-center">
          {terms}
        </ThemedText>
      ) : null}
      {dismiss ? (
        <Touchable className="min-h-10 items-center justify-center" onPress={dismiss.onPress} haptic="select" accessibilityRole="button">
          <ThemedText type="labelSm" color={muted}>
            {dismiss.label}
          </ThemedText>
        </Touchable>
      ) : null}
      {action ? <SubscriptionLegalLinks /> : null}
    </View>
  );
}
