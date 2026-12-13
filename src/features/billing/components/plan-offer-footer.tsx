import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { GoldButton } from '@/components/ui/gold-button';
import { PitchSheet } from '@/features/billing/components/pitch-sheet';
import type { PitchBodyProps } from '@/features/billing/components/pitch-body';
import type { PlanCommitProps } from '@/features/billing/components/plan-commit';
import { PlanPriceLine, type PlanPriceLineProps } from '@/features/billing/components/plan-price-line';
import type { PlanWaysInProps } from '@/features/billing/components/plan-ways-in';
import { SubscriptionLegalLinks } from '@/features/billing/components/subscription-legal-links';
import { WaysInSheet } from '@/features/billing/components/ways-in-sheet';
import { otherPitch } from '@/features/billing/utils/plan-pitch';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface PlanOfferFooterProps extends PitchBodyProps {
  action: PlanCommitProps['action'];
  note: string | null;
  terms: string | null;
  price: Omit<PlanPriceLineProps, 'onIncluded'> & { showPrice: boolean };
  /** To the three sizes, or null where there is nothing bigger. */
  onMore: (() => void) | null;
  /** Null for somebody who already has a plan. */
  waysIn: PlanWaysInProps | null;
}

/**
 * The foot of the paywall's main view: the price, the button that pays it,
 * and one row of quiet ways elsewhere.
 *
 * Pinned, so the price, the renewal terms and the legal links are on screen
 * with the button that buys (App Review 3.1.2, and Play's disclosure rule).
 */
export function PlanOfferFooter({ pitch, voices, action, note, terms, price, onMore, waysIn }: PlanOfferFooterProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  const [open, setOpen] = React.useState<'included' | 'restore' | null>(null);
  const close = () => setOpen(null);
  const { showPrice, ...line } = price;
  const links = [
    ...(onMore ? [{ label: 'ALL PLANS', onPress: onMore }] : []),
    ...(waysIn ? [{ label: 'RESTORE', onPress: () => setOpen('restore') }] : []),
  ];

  return (
    <View className="gap-2">
      {note ? (
        <ThemedText type="bodySm" color={muted} className="text-center">
          {note}
        </ThemedText>
      ) : null}
      {showPrice ? <PlanPriceLine {...line} onIncluded={() => setOpen('included')} /> : null}
      {action ? <GoldButton {...action} icon={undefined} size="compact" /> : null}
      {terms ? (
        <ThemedText type="bodySm" color={muted} className="text-center">
          {terms}
        </ThemedText>
      ) : null}
      <SubscriptionLegalLinks leading={links} />

      <PitchSheet
        visible={open === 'included'}
        onClose={close}
        pitch={otherPitch(pitch)}
        voices={voices}
        action={action}
      />
      {waysIn ? <WaysInSheet visible={open === 'restore'} onClose={close} {...waysIn} /> : null}
    </View>
  );
}
