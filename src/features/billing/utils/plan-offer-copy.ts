/**
 * What the paywall says, to each kind of reader.
 *
 * The paywall sells Maester alone, with the bigger plans one tap deeper. Who
 * is looking decides which of the two it opens on, what it is called, what
 * the gold button buys and what the way out is. All of that is decided here,
 * once, so the plans sheet, Settings and the manage sheet cannot describe the
 * same reader three ways. The table it follows is in
 * `docs/1.7.0-research/5-paywall.md` §1.
 *
 * Pure, so every state can be tested on its own.
 */
import { CREDIT_PLANS, PLAN_ORDER, planRank, type PlanId } from 'samwell-shared';

import { messageRange } from '@/features/billing/utils/plan-facts';
import {
  biggerPlan,
  isLow,
  planReader,
  tierName,
  type PlanOfferFacts,
  type PlanView,
} from '@/features/billing/utils/plan-reader';

/** Samwell's pitch, in the one line the card has room for. */
export const ROUTER_LINE = 'He picks the best brain for each message.';
/** Under the card, beside the padlock. */
export const TRUST_LINE = 'None of his brains keep what you send.';
/** The longer form, behind the card's "i". */
export const ROUTER_PITCH =
  "Samwell has the world's best brains at his disposal. For each message he picks the one that fits: a fast one for a quick question, the strongest for a hard one.";
/** Under the three sizes. */
export const SIZES_FOOTNOTE = 'Harder questions use more neurons. Plans differ only in how many.';

const SAME_THING = 'Same brains, same voices. More of him each month.';
const REPLACES_INSIDER = 'A plan you buy takes the place of your insider plan.';
const RENEWS = 'Renews monthly. Cancel any time.';

/** One size, as its row reads. */
export interface SizeRow {
  plan: PlanId;
  name: string;
  /** "10,000". */
  neurons: string;
  detail: string;
  /** The plan already held: drawn as theirs, and not to be chosen. */
  held: boolean;
}

function heldDetail(facts: PlanOfferFacts): string {
  const until = facts.until ? `${facts.insider ? 'until' : facts.ending ? 'ends' : 'renews'} ${facts.until}` : null;
  const left = facts.insider ? null : `${facts.available.toLocaleString('en-US')} left`;
  return ['YOUR PLAN', left, until].filter(Boolean).join(' · ');
}

/** What tells one size from another: how far it goes, or how many Maesters it is. */
function sizeDetail(plan: PlanId): string {
  if (plan === 'maester') {
    const { fewest, most } = messageRange(plan);
    return `About ${fewest} to ${most} messages`;
  }
  const times = Math.round(CREDIT_PLANS[plan].monthlyCredits / CREDIT_PLANS.maester.monthlyCredits);
  return `${times}× Maester`;
}

function sizeRow(plan: PlanId, facts: PlanOfferFacts | null): SizeRow {
  const held = facts?.plan === plan;
  return {
    plan,
    name: tierName(plan),
    neurons: CREDIT_PLANS[plan].monthlyCredits.toLocaleString('en-US'),
    detail: held && facts ? heldDetail(facts) : sizeDetail(plan),
    held,
  };
}

/** All three to somebody new; to a plan holder, theirs and the ones above it. */
export function sizeRows(facts: PlanOfferFacts): SizeRow[] {
  return PLAN_ORDER.slice(facts.plan ? planRank(facts.plan) : 0).map((plan) => sizeRow(plan, facts));
}

/** The plans below the one held, nearest first, for a downgrade. */
export function downgradeRows(plan: PlanId): SizeRow[] {
  return PLAN_ORDER.slice(0, planRank(plan))
    .reverse()
    .map((lower) => sizeRow(lower, null));
}

/** Everything the paywall says around its card or its rows. */
export interface PlanScreen {
  title: string;
  line: string;
  /** The back row's word, when this view was reached from another. */
  back: string | null;
  /** The way to the sizes, from the main view. */
  more: boolean;
  /** The gold button, or null where there is nothing to buy here. */
  action: { plan: PlanId; label: string; accessibilityLabel: string } | null;
  /** Said above the button. */
  note: string | null;
  /** What is charged and how, under the button. Null where nothing is for sale. */
  terms: string | null;
  /** The way out beside the button, for somebody who was brought here. */
  dismiss: string | null;
}

const NOTHING = { back: null, more: false, action: null, note: null, terms: null, dismiss: null };

function action(plan: PlanId, verb: string): PlanScreen['action'] {
  return {
    plan,
    label: `${verb} ${tierName(plan).toUpperCase()}`,
    accessibilityLabel: `${verb} ${CREDIT_PLANS[plan].label}`,
  };
}

/** The terms under a button that does not name the price itself. */
function terms(price: string | null): string {
  return price ? `${price} a month. ${RENEWS}` : RENEWS;
}

function offerScreen(facts: PlanOfferFacts, price: string | null, wallLine: string): PlanScreen {
  if (facts.insider && facts.plan) {
    const bigger = biggerPlan(facts.plan) !== null;
    return {
      ...NOTHING,
      title: facts.until ? `${tierName(facts.plan)} is yours until ${facts.until}` : `${tierName(facts.plan)} is yours`,
      line: 'Given to you by Open Citadel. Nothing is charged.',
      more: bigger,
      note: bigger ? REPLACES_INSIDER : null,
    };
  }
  return {
    ...NOTHING,
    title: 'Samwell Cloud',
    line: wallLine,
    more: true,
    action: {
      plan: 'maester',
      // Never a price the store has not quoted.
      label: price ? `START FOR ${price} A MONTH` : 'START',
      accessibilityLabel: `Start ${CREDIT_PLANS.maester.label}${price ? `, ${price} a month` : ''}`,
    },
    terms: RENEWS,
  };
}

function lowLine(facts: PlanOfferFacts): string {
  const more = facts.upgradeAddsNow
    ? 'A bigger plan adds more today.'
    : `A bigger plan adds more ${facts.until ? `from ${facts.until}` : 'from your next renewal'}.`;
  return `You have used most of this month's neurons. ${more}`;
}

function sizesScreen(facts: PlanOfferFacts, selected: PlanId, price: string | null): PlanScreen {
  const reader = planReader(facts);
  const title = 'More neurons';
  switch (reader) {
    case 'new':
      return { ...NOTHING, title, line: SAME_THING, back: 'MAESTER', action: action(selected, 'CHOOSE'), terms: terms(price) };
    case 'insider': {
      const buying = selected !== facts.plan;
      return {
        ...NOTHING,
        title,
        line: SAME_THING,
        back: tierName(facts.plan ?? 'maester').toUpperCase(),
        action: buying ? action(selected, 'CHOOSE') : null,
        note: buying ? REPLACES_INSIDER : null,
        terms: buying ? terms(price) : null,
      };
    }
    case 'top':
      return {
        ...NOTHING,
        title,
        line:
          isLow(facts.available, facts.grant) && facts.until && !facts.ending
            ? `You are on the largest plan. Your neurons renew on ${facts.until}.`
            : 'You are on the largest plan.',
        dismiss: 'CLOSE',
      };
    default:
      return {
        ...NOTHING,
        title,
        line: reader === 'low' ? lowLine(facts) : SAME_THING,
        action: action(selected, 'UPGRADE TO'),
        // Somebody running low has already been told when, in the line.
        note:
          reader === 'holder' && !facts.upgradeAddsNow
            ? `The extra neurons start ${facts.until ? `on ${facts.until}` : 'at your next renewal'}.`
            : null,
        terms: terms(price),
        dismiss: 'NOT NOW',
      };
  }
}

/** The paywall for this reader, on this view. `price` is the store's for whatever the button buys. */
export function planScreen(
  facts: PlanOfferFacts,
  { view, selected, price, wallLine }: { view: PlanView; selected: PlanId; price: string | null; wallLine: string },
): PlanScreen {
  return view === 'offer' ? offerScreen(facts, price, wallLine) : sizesScreen(facts, selected, price);
}

/** The manage sheet's way down: a smaller plan, from the next renewal. */
export function downgradeScreen(selected: PlanId, price: string | null): PlanScreen {
  return {
    ...NOTHING,
    title: 'Downgrade plan',
    line: 'Your current plan stays active until the next renewal.',
    action: action(selected, 'DOWNGRADE TO'),
    terms: price ? `${price} a month from your next renewal. Cancel any time.` : RENEWS,
  };
}
