import { useQuery } from '@tanstack/react-query';
import React from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import { planForPackage, type PlanId, type VoiceFigures } from 'samwell-shared';

import { PURCHASES_ENABLED } from '@/constants/revenuecat';
import {
  createOfferingQueryOptions,
  createPlanPreviewQueryOptions,
  prefetchPlanOffer,
} from '@/query-manager/billing';

export type PlanOffer = {
  /** The store package behind each plan, keyed exactly. See `planForPackage`. */
  packages: Partial<Record<PlanId, PurchasesPackage>>;
  /** The cloud reading voices and their hours on each plan. Null until the server says. */
  voices: VoiceFigures | null;
  /**
   * The prices are in hand. Only the price waits: everything else the paywall
   * says is a constant of the plans, so it is drawn at once.
   */
  ready: boolean;
  /** The store could not be reached for prices, even after retrying. */
  failed: boolean;
  retry: () => void;
};

/**
 * The plans on sale, for the paywall.
 *
 * Both answers come from TanStack Query and are usually already cached: the
 * account store prefetches them the moment the purchases SDK is configured,
 * and Settings asks again when it opens (`useWarmPlanOffer`), so on most
 * opens the prices are there on the first render. The voices are only for the
 * info sheet, so nothing waits on them.
 *
 * `enabled` waits for the identity to settle, because the account store is
 * what configures the purchases SDK and asking before it throws.
 */
export function usePlanOffer(enabled: boolean): PlanOffer {
  const offering = useQuery(createOfferingQueryOptions({ enabled: enabled && PURCHASES_ENABLED }));
  const preview = useQuery(createPlanPreviewQueryOptions({ enabled }));

  const packages = React.useMemo(() => {
    const out: Partial<Record<PlanId, PurchasesPackage>> = {};
    for (const pkg of offering.data?.availablePackages ?? []) {
      const plan = planForPackage(pkg.identifier);
      if (plan) out[plan] = pkg;
    }
    return out;
  }, [offering.data]);

  const { refetch: refetchOffering } = offering;
  const { refetch: refetchPreview } = preview;
  const retry = React.useCallback(() => {
    void refetchOffering();
    void refetchPreview();
  }, [refetchOffering, refetchPreview]);

  return {
    packages,
    voices: preview.data?.voices ?? null,
    ready: offering.isSuccess,
    // Not while asking again, so TRY AGAIN visibly does something: the price
    // goes back to waiting until the answer does.
    failed: offering.isError && !offering.isFetching,
    retry,
  };
}

/**
 * Ask for the plans before anybody asks to see them.
 *
 * For the screen the paywall lives on, called while it is still a tap away.
 * Launch already asks once, but that one attempt can miss: no network yet, or
 * Play Billing answering empty in its first moments. Asked again here, the
 * prices are in hand by the time Cloud is chosen. It costs nothing when they
 * already are: a prefetch of something still fresh does not go to the store,
 * and one already in flight is joined rather than repeated.
 *
 * Nothing subscribes, so the answer landing redraws nothing.
 */
export function useWarmPlanOffer(enabled: boolean): void {
  React.useEffect(() => {
    if (enabled) prefetchPlanOffer();
  }, [enabled]);
}
