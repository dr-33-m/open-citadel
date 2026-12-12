/**
 * What the usage page says: how many Neurons are left out of how many, what
 * the rest went on, when more arrive, and what is left in things a reader can
 * picture.
 *
 * Pure, so it can be tested on its own.
 */
import { DEEP_COST_FACTOR, type CreditBalance, type Depth, type PeriodSpend } from 'samwell-shared';

import { insiderMeterDetail } from '@/features/billing/utils/insider';
import { MESSAGE_MIXES, roundDownToTwoFigures } from '@/features/billing/utils/plan-facts';
import { isLow } from '@/features/billing/utils/plan-reader';
import { formatSubscriptionDate } from '@/features/billing/utils/subscription-lifecycle';
import type { SubscriptionLifecycle } from '@/services/purchase-lifecycle';
import { listeningTime } from '@/utils/format';

const LABELS: Record<keyof PeriodSpend, string> = {
  chats: 'Chats',
  listening: 'Listening',
  transcripts: 'Podcast transcripts',
};
const ORDER: readonly (keyof PeriodSpend)[] = ['chats', 'listening', 'transcripts'];

/** A message of the usual mix, in Neurons. */
const TYPICAL_MESSAGE = MESSAGE_MIXES.find((mix) => mix.key === 'mixed')?.neurons ?? 10;

export interface UsageSpendLine {
  key: keyof PeriodSpend;
  label: string;
  amount: string;
}

export interface UsageSummary {
  left: string;
  total: string;
  /** Little enough left to say so. */
  low: boolean;
  /** How full the bar is, 0 to 1: it starts full and drains. */
  leftShare: number;
  /** What the rest went on. Empty with nothing spent. */
  spent: UsageSpendLine[];
  /** When more arrive, or when the plan stops. */
  resets: string | null;
  /** What is left, as messages or as listening: one or the other, not both. */
  enough: { messages: string; listening: { value: string; unit: string } | null } | null;
}

function resetLine(balance: CreditBalance, lifecycle: SubscriptionLifecycle | null): string | null {
  // An insider plan has no store to renew it: say when the whole of it ends.
  const insider = insiderMeterDetail(balance);
  if (insider) return `${insider.charAt(0).toUpperCase()}${insider.slice(1)}.`;
  const own = lifecycle?.plan === balance.plan ? lifecycle : null;
  const date = formatSubscriptionDate(own?.expiresAt ?? balance.periodEndsAt);
  if (!date) return null;
  if (own?.billingIssueDetectedAt) return `Payment issue. You have access until ${date}.`;
  if (own?.willRenew === false) return `Your plan ends on ${date}.`;
  return `Resets on ${date}. Unused neurons roll over.`;
}

export function usageSummary({
  balance,
  spend,
  lifecycle,
  depth = 'everyday',
  listeningHours,
}: {
  balance: CreditBalance;
  /** Null from a server that does not say what was spent. */
  spend: PeriodSpend | null;
  lifecycle: SubscriptionLifecycle | null;
  /** How hard he thinks: Deep makes a message cost more, so the same neurons make fewer. */
  depth?: Depth;
  /** Hours the plan's whole month buys on the voice the reader listens in. */
  listeningHours: number | null;
}): UsageSummary {
  const available = Math.max(0, balance.available);
  const grant = Math.max(0, balance.grant);
  const gone = spend ? ORDER.reduce((sum, key) => sum + spend[key], 0) : 0;
  // What there was to spend: what is left and what went. Without the second,
  // the month's grant, or the balance where rollover has taken it past that.
  const total = spend ? available + gone : Math.max(grant, available);
  const spent = spend
    ? ORDER.filter((key) => spend[key] > 0).map((key) => ({
        key,
        label: LABELS[key],
        amount: spend[key].toLocaleString('en-US'),
      }))
    : [];
  const messages = roundDownToTwoFigures(available / (TYPICAL_MESSAGE * (depth === 'deep' ? DEEP_COST_FACTOR : 1)));
  const hours = listeningHours != null && grant > 0 ? (available / grant) * listeningHours : null;

  return {
    left: available.toLocaleString('en-US'),
    total: total.toLocaleString('en-US'),
    low: isLow(available, grant),
    leftShare: total > 0 ? available / total : 0,
    spent,
    resets: resetLine(balance, lifecycle),
    enough:
      messages > 0
        ? { messages: messages.toLocaleString('en-US'), listening: hours ? listeningTime(hours) : null }
        : null,
  };
}
