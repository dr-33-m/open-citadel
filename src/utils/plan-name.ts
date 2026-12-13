import { CREDIT_PLANS, type PlanId } from 'samwell-shared';

/** "Grand Maester Samwell" as a label has room for it: "GRAND MAESTER". */
export function planShortName(plan: PlanId): string {
  return CREDIT_PLANS[plan].label.replace(/\s*Samwell$/, '').toUpperCase();
}
