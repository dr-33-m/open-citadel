import React from 'react';
import { View, type TextStyle } from 'react-native';

import { Check, Info } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { PrefixIcon } from '@/components/ui/prefix-icon';
import { Shimmer } from '@/components/ui/shimmer';
import { Touchable } from '@/components/ui/touchable';
import { PlanOfferFailed } from '@/features/billing/components/plan-offer-failed';
import { messageRange } from '@/features/billing/utils/plan-facts';
import { PLAN_ICON } from '@/features/billing/utils/plan-icon';
import { ROUTER_LINE } from '@/features/billing/utils/plan-offer-copy';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { CreditPlan } from 'samwell-shared';

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

export interface PlanCardProps {
  plan: CreditPlan;
  /**
   * The store's own price string, localised and authoritative, or null until
   * the store has answered. Never a price this app made up.
   */
  price: string | null;
  /** Left off for a plan that was given: there is nothing to charge. */
  showPrice: boolean;
  /** The store would not give its prices: the way to ask again takes the price's place. */
  failed: boolean;
  onRetry: () => void;
  /** Opens the sheet that says how far the month goes. */
  onInfo: () => void;
}

/**
 * The one plan on offer, as a card: its price and the four things it buys.
 *
 * Everything but the price is a constant of the plan, so the card arrives
 * whole and only the price waits on the store. No button of its own: the
 * commit is pinned under it (`PlanCommit`).
 */
export function PlanCard({ plan, price, showPrice, failed, onRetry, onInfo }: PlanCardProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];
  const gold = tokens['--color-primary'];
  const { fewest, most } = messageRange(plan.id);
  const points = [
    { text: `${plan.monthlyCredits.toLocaleString('en-US')} Neurons a month`, under: `About ${fewest} to ${most} messages` },
    { text: ROUTER_LINE },
    { text: 'Every cloud voice' },
    { text: 'Unused neurons roll over' },
  ];

  return (
    <Card className="gap-4 p-4">
      <View className="flex-row items-center gap-3">
        <PrefixIcon icon={PLAN_ICON[plan.id]} size={36} color={gold} />
        <ThemedText type="headlineSm" className="flex-1">
          {plan.label}
        </ThemedText>
        <Touchable onPress={onInfo} haptic="select" hitSlop={12} accessibilityRole="button" accessibilityLabel={`About ${plan.label}`}>
          <Info size={18} color={muted} />
        </Touchable>
      </View>

      {!showPrice ? null : failed ? (
        <PlanOfferFailed onRetry={onRetry} />
      ) : (
        <View className="flex-row items-baseline gap-2">
          {price ? (
            <ThemedText type="headlineLg" numberOfLines={1} className="shrink">
              {price}
            </ThemedText>
          ) : (
            // Waiting on the store rather than inventing a number. Sized to a
            // short price so nothing moves when the real one lands.
            <Shimmer as="view">
              <View className="h-9 w-20 bg-muted" />
            </Shimmer>
          )}
          <ThemedText type="bodySm" color={muted}>
            a month
          </ThemedText>
        </View>
      )}

      <View className="gap-2">
        {points.map((point) => (
          <View key={point.text} className="flex-row items-start gap-3">
            {/* Optically centres a 14pt tick on a 24pt line, and stays put when the line wraps. */}
            <View className="mt-1">
              <Check size={14} color={gold} />
            </View>
            <View className="flex-1">
              <ThemedText type="bodyMd" style={TABULAR}>
                {point.text}
              </ThemedText>
              {point.under ? (
                <ThemedText type="bodySm" color={muted} style={TABULAR}>
                  {point.under}
                </ThemedText>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}
