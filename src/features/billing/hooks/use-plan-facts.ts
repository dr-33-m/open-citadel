import { openingView, planOfferFacts, planReader, type PlanOfferFacts, type PlanView } from '@/features/billing/utils/plan-reader';
import { useSubscriptionStore } from '@/stores/subscription';

/** Who is looking at the paywall, from the subscription store. */
export function usePlanOfferFacts(): PlanOfferFacts {
  const plan = useSubscriptionStore((s) => (s.status === 'active' ? s.plan : null));
  const balance = useSubscriptionStore((s) => s.balance);
  const lifecycle = useSubscriptionStore((s) => s.lifecycle);
  return planOfferFacts({ plan, balance, lifecycle });
}

/**
 * The view the paywall opens on, for whoever is looking: the offer for somebody
 * without a plan, the sizes for somebody with one. A string, so a sheet that
 * asks only redraws when the answer changes and not with every neuron spent.
 */
export function useOpeningView(): PlanView {
  const opening = useSubscriptionStore((s) =>
    openingView(
      planReader(
        planOfferFacts({
          plan: s.status === 'active' ? s.plan : null,
          balance: s.balance,
          lifecycle: s.lifecycle,
        }),
      ),
    ),
  );
  return opening;
}
