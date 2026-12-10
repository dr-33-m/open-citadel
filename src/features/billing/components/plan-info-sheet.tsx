import React from 'react';
import { View } from 'react-native';

import { AudioLines, Brain, type LucideIcon } from '@/components/icons';
import { PageFade } from '@/components/scroll-fades';
import { ThemedText } from '@/components/themed-text';
import { PrefixIcon } from '@/components/ui/prefix-icon';
import { Sheet } from '@/components/ui/sheet';
import { PlanNeurons } from '@/features/billing/components/plan-neurons';
import { PlanSpendPanes } from '@/features/billing/components/plan-spend-panes';
import { PlanSpendTile } from '@/features/billing/components/plan-spend-tile';
import { usePlanInfo } from '@/features/billing/hooks/use-plan-info';
import { PLAN_ICON } from '@/features/billing/utils/plan-icon';
import { ROUTER_LINE, ROUTER_PITCH } from '@/features/billing/utils/plan-offer-copy';
import type { PlanSpend } from '@/features/billing/utils/plan-spend';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { CreditPlan, VoiceFigures } from 'samwell-shared';

const SPEND_ICON: Record<PlanSpend, LucideIcon> = { messages: Brain, voices: AudioLines };

export interface PlanInfoSheetProps {
  visible: boolean;
  onClose: () => void;
  plan: CreditPlan;
  /** The cloud reading voices and their hours; null until the server says, which leaves the messages alone. */
  voices?: VoiceFigures | null;
  /** The side whoever raised the sheet was asking about. */
  opensOn?: PlanSpend;
}

/**
 * What a plan buys, as one figure and the two things it is spent on.
 *
 * How Samwell picks his brain, then the month's Neurons, because they are the
 * one thing bought. Under them sit two equal tiles, messages and voices, each
 * saying how far the whole month would go spent its way: that the two draw on
 * one balance is the thing a reader most needs to take away, so it is the
 * layout itself and not a sentence. The tiles are also the tabs, and the
 * chosen one shows its figure case by case beneath (`PlanSpendPanes`).
 */
export function PlanInfoSheet({ visible, onClose, plan, voices = null, opensOn = 'messages' }: PlanInfoSheetProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];
  const info = usePlanInfo({ plan, voices, opensOn });

  return (
    // A fixed viewport gives the registered scroll view a real box to scroll
    // inside, and keeps the sheet still as the sides trade places.
    <Sheet visible={visible} onClose={onClose} stackBehavior="push" fixedHeightRatio={0.82} scrollable>
      <View className="flex-row items-center gap-3 px-6 pt-2">
        <PrefixIcon icon={PLAN_ICON[plan.id]} color={tokens['--color-primary']} />
        <View className="flex-1 gap-0.5">
          <ThemedText type="headlineSm">{plan.label}</ThemedText>
          <ThemedText type="bodySm" color={muted}>
            {ROUTER_LINE}
          </ThemedText>
        </View>
      </View>
      <PageFade edges="both" surface="popover">
        <Sheet.ScrollView showsVerticalScrollIndicator={false}>
          <View className="gap-6 px-6 py-6">
            <ThemedText type="bodyMd">{ROUTER_PITCH}</ThemedText>

            <PlanNeurons plan={plan} />

            <View className="gap-2">
              <ThemedText type="labelSm" color={muted}>
                HOW FAR A MONTH GOES
              </ThemedText>
              <View className="flex-row gap-3" accessibilityRole="tablist">
                {info.tiles.map((tile) => (
                  <PlanSpendTile
                    key={tile.key}
                    icon={SPEND_ICON[tile.key]}
                    label={tile.label}
                    figure={tile.figure}
                    active={tile.key === info.shown}
                    onSelect={() => info.choose(tile.key)}
                  />
                ))}
              </View>
            </View>

            <PlanSpendPanes shown={info.shown} sides={info.sides} />
          </View>
        </Sheet.ScrollView>
      </PageFade>
    </Sheet>
  );
}
