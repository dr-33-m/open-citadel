import React from 'react';
import { View } from 'react-native';

import { ChevronRight } from '@/components/icons';
import { TrustLine } from '@/components/stage/trust-line';
import { ThemedText } from '@/components/themed-text';
import { Touchable } from '@/components/ui/touchable';
import { PlanCard, type PlanCardProps } from '@/features/billing/components/plan-card';
import { PlanInfoSheet } from '@/features/billing/components/plan-info-sheet';
import { TRUST_LINE } from '@/features/billing/utils/plan-offer-copy';
import type { PlanSpend } from '@/features/billing/utils/plan-spend';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { CREDIT_PLANS, type PlanId, type VoiceFigures } from 'samwell-shared';

export interface PlanOfferProps extends Omit<PlanCardProps, 'plan' | 'onInfo'> {
  plan: PlanId;
  /** The cloud voices and their hours, for the info sheet. Null until the server says. */
  voices: VoiceFigures | null;
  /** The side the info sheet opens on: the voices, where a voice is what the wall was. */
  infoOpensOn?: PlanSpend;
  /** To the three sizes, or null where there is nothing bigger. */
  onMore: (() => void) | null;
}

/**
 * The paywall's main view: Maester alone, what happens to what is sent, and
 * one quiet way to the bigger plans.
 */
export function PlanOffer({ plan, voices, infoOpensOn, onMore, ...card }: PlanOfferProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];
  const gold = tokens['--color-primary'];
  const [infoOpen, setInfoOpen] = React.useState(false);

  return (
    <View className="gap-4">
      <PlanCard {...card} plan={CREDIT_PLANS[plan]} onInfo={() => setInfoOpen(true)} />
      <TrustLine text={TRUST_LINE} />
      {onMore ? (
        <Touchable
          className="min-h-11 flex-row items-center justify-between gap-3"
          onPress={onMore}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel="More neurons"
          accessibilityHint="See the bigger plans"
        >
          <ThemedText type="bodySm" color={muted} className="shrink">
            Talk to him a lot?
          </ThemedText>
          <View className="flex-row items-center gap-1">
            <ThemedText type="labelSm" color={gold}>
              MORE NEURONS
            </ThemedText>
            <ChevronRight size={16} color={gold} />
          </View>
        </Touchable>
      ) : null}
      {infoOpen ? (
        <PlanInfoSheet visible onClose={() => setInfoOpen(false)} plan={CREDIT_PLANS[plan]} voices={voices} opensOn={infoOpensOn} />
      ) : null}
    </View>
  );
}
