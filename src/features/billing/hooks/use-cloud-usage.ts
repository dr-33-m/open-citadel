import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import type { PlanId } from 'samwell-shared';

import { showToast } from '@/components/toast/toast-provider';
import { tierName } from '@/features/billing/utils/plan-reader';
import { storePrices } from '@/features/billing/utils/price';
import { usageSummary } from '@/features/billing/utils/usage-summary';
import { hoursOn } from '@/features/tts/utils/cloud-voice-cards';
import { createCloudVoicesQueryOptions } from '@/query-manager/cloud-voices';
import { useSettingsStore } from '@/stores/settings';
import { useSubscriptionStore } from '@/stores/subscription';

/** What the usage page shows for the plan held. */
export function useCloudUsage(plan: PlanId | null, packages: Partial<Record<PlanId, PurchasesPackage>>) {
  const balance = useSubscriptionStore((s) => s.balance);
  const spend = useSubscriptionStore((s) => s.spend);
  const lifecycle = useSubscriptionStore((s) => s.lifecycle);
  const error = useSubscriptionStore((s) => s.error);
  const depth = useSettingsStore((s) => s.depth);
  const setDepth = useSettingsStore((s) => s.setDepth);
  const voices = useQuery(createCloudVoicesQueryOptions()).data ?? null;

  useEffect(() => {
    if (error) showToast({ message: error, key: 'billing' });
  }, [error]);

  if (!plan) return null;
  const price = storePrices(packages)[plan];
  // The most listening the month can be: the voice that goes furthest.
  const hours = (voices?.models ?? []).map((model) => hoursOn(model, plan)).filter((value): value is number => value != null);

  return {
    plan: {
      name: tierName(plan),
      detail: balance.source === 'insider' ? 'Given to you, nothing is charged' : price ? `${price} a month` : null,
    },
    depth: { value: depth, onChange: setDepth },
    usage: usageSummary({ balance, spend, lifecycle, depth, listeningHours: hours.length ? Math.max(...hours) : null }),
  };
}
