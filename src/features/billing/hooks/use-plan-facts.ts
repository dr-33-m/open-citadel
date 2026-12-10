import { Platform } from 'react-native';

import { planOfferFacts, type PlanOfferFacts } from '@/features/billing/utils/plan-reader';
import { useSubscriptionStore } from '@/stores/subscription';

/** The App Store starts a new period on an upgrade, so the neurons land at once. Google Play does not. */
export const UPGRADE_ADDS_NOW = Platform.OS === 'ios';

/** Who is looking at the paywall, from the subscription store. */
export function usePlanOfferFacts(): PlanOfferFacts {
  const plan = useSubscriptionStore((s) => (s.status === 'active' ? s.plan : null));
  const balance = useSubscriptionStore((s) => s.balance);
  const lifecycle = useSubscriptionStore((s) => s.lifecycle);
  return planOfferFacts({ plan, balance, lifecycle, upgradeAddsNow: UPGRADE_ADDS_NOW });
}
