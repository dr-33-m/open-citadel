import { describe, expect, it } from 'vitest';
import { NO_PLAN_BALANCE, PLAN_ORDER, type PlanId } from 'samwell-shared';

import {
  downgradeRows,
  downgradeScreen,
  planScreen,
  sizeRows,
} from '../plan-offer-copy';
import {
  biggerPlan,
  defaultSize,
  isLow,
  openingView,
  planOfferFacts,
  planReader,
  type PlanOfferFacts,
  type PlanView,
} from '../plan-reader';

const WALL = 'Samwell Cloud needs a plan to answer.';

const NEW: PlanOfferFacts = {
  plan: null,
  insider: false,
  available: 0,
  grant: 0,
  until: null,
  ending: false,
  upgradeAddsNow: false,
};
const on = (plan: PlanId, available: number, grant: number): PlanOfferFacts => ({
  ...NEW,
  plan,
  available,
  grant,
  until: '10 Jan',
});
const MAESTER_LOW = on('maester', 140, 2_500);
const MAESTER = on('maester', 2_000, 2_500);
const GRAND = on('grand_maester', 9_000, 10_000);
const ARCH = on('archmaester', 20_000, 30_000);
const INSIDER: PlanOfferFacts = { ...on('maester', 2_000, 2_500), insider: true, until: '13 Oct 2027' };

/** The screen a reader opens on, as the hook asks for it. */
function opening(facts: PlanOfferFacts, price: string | null = '$20') {
  const view = openingView(planReader(facts));
  return { view, screen: planScreen(facts, { view, selected: defaultSize(facts), price, wallLine: WALL }) };
}
const screen = (facts: PlanOfferFacts, view: PlanView, selected: PlanId, price: string | null = '$20') =>
  planScreen(facts, { view, selected, price, wallLine: WALL });

describe('a first-time buyer', () => {
  it('opens on Maester alone, under the line of the wall that brought them', () => {
    const { view, screen: s } = opening(NEW, '$6');
    expect(planReader(NEW)).toBe('new');
    expect(view).toBe('offer');
    expect(s).toMatchObject({ title: 'Personal mentor.', line: WALL, more: true, back: null, dismiss: null });
    expect(s.action).toMatchObject({ plan: 'maester', label: 'GET SAMWELL CLOUD' });
    expect(s.action?.accessibilityLabel).toContain('$6 a month');
    expect(s.terms).toBe('Renews monthly. Cancel any time.');
  });

  it('is pitched on the voices where a voice was the wall, each half with its own line', () => {
    expect(planScreen(NEW, { view: 'offer', selected: 'maester', price: '$6', pitch: 'voices' })).toMatchObject({
      title: 'Instant audiobooks.',
      line: 'Your books and blogs read lively.',
    });
    expect(planScreen(NEW, { view: 'offer', selected: 'maester', price: '$6' }).line).toBe(
      'Samwell guides you with the best AI brains.',
    );
  });

  it('sees all three sizes one tap deeper, with Maester chosen and a way back', () => {
    expect(sizeRows(NEW).map((row) => [row.name, row.neurons, row.detail, row.held])).toEqual([
      ['Maester', '2,500', 'About 170 to 1,000 messages', false],
      ['Grand Maester', '10,000', '4× Maester', false],
      ['Archmaester', '30,000', '12× Maester', false],
    ]);
    expect(defaultSize(NEW)).toBe('maester');
    const s = screen(NEW, 'sizes', 'maester', '$6');
    expect(s).toMatchObject({ title: 'More neurons', line: 'Same brains, same voices. More of him each month.', back: 'MAESTER', dismiss: null });
    expect(s.action?.label).toBe('CHOOSE MAESTER');
    expect(s.terms).toBe('$6 a month. Renews monthly. Cancel any time.');
    expect(screen(NEW, 'sizes', 'archmaester').action?.label).toBe('CHOOSE ARCHMAESTER');
  });
});

describe('Maester, low or out', () => {
  it('opens on the sizes with Grand Maester chosen, and NOT NOW as the way out', () => {
    const { view, screen: s } = opening(MAESTER_LOW);
    expect(planReader(MAESTER_LOW)).toBe('low');
    expect(view).toBe('sizes');
    expect(defaultSize(MAESTER_LOW)).toBe('grand_maester');
    expect(s).toMatchObject({ title: 'More neurons', back: null, dismiss: 'NOT NOW' });
    expect(s.action).toMatchObject({ plan: 'grand_maester', label: 'UPGRADE TO GRAND MAESTER' });
    expect(opening({ ...MAESTER_LOW, available: 0 }).view).toBe('sizes');
  });

  it('marks their own row with what is left and when it renews', () => {
    const [mine] = sizeRows(MAESTER_LOW);
    expect(mine).toMatchObject({ plan: 'maester', held: true, detail: 'YOUR PLAN · 140 left · renews 10 Jan' });
    expect(sizeRows({ ...MAESTER_LOW, ending: true })[0].detail).toBe('YOUR PLAN · 140 left · ends 10 Jan');
    expect(sizeRows({ ...MAESTER_LOW, until: null })[0].detail).toBe('YOUR PLAN · 140 left');
  });

  it('only says today where the upgrade really adds neurons at once', () => {
    expect(opening({ ...MAESTER_LOW, upgradeAddsNow: true }).screen.line).toBe(
      "You have used most of this month's neurons. A bigger plan adds more today.",
    );
    const later = opening(MAESTER_LOW).screen;
    expect(later.line).toBe("You have used most of this month's neurons. A bigger plan adds more from 10 Jan.");
    expect(later.line).not.toContain('today');
    expect(opening({ ...MAESTER_LOW, until: null }).screen.line).toContain('from your next renewal');
  });

  it('starts at the existing low share', () => {
    expect(isLow(250, 2_500)).toBe(true);
    expect(isLow(251, 2_500)).toBe(false);
    expect(isLow(0, 0)).toBe(false);
  });
});

describe('a plan holder who is not low', () => {
  it('opens on the sizes too, and is told when the extra neurons start', () => {
    const { view, screen: s } = opening(MAESTER);
    expect(planReader(MAESTER)).toBe('holder');
    expect(view).toBe('sizes');
    expect(s.line).toBe('Same brains, same voices. More of him each month.');
    expect(s.note).toBe('The extra neurons start on 10 Jan.');
    expect(opening({ ...MAESTER, upgradeAddsNow: true }).screen.note).toBeNull();
  });
});

describe('Grand Maester', () => {
  it('is offered Archmaester alone, beside their own row', () => {
    expect(opening(GRAND).view).toBe('sizes');
    expect(sizeRows(GRAND).map((row) => [row.plan, row.held])).toEqual([
      ['grand_maester', true],
      ['archmaester', false],
    ]);
    expect(defaultSize(GRAND)).toBe('archmaester');
    expect(opening(GRAND).screen.action?.label).toBe('UPGRADE TO ARCHMAESTER');
  });
});

describe('Archmaester', () => {
  it('has nothing to buy, and a way to close', () => {
    const { screen: s } = opening(ARCH);
    expect(planReader(ARCH)).toBe('top');
    expect(biggerPlan('archmaester')).toBeNull();
    expect(s).toMatchObject({ line: 'You are on the largest plan.', action: null, terms: null, dismiss: 'CLOSE' });
    expect(sizeRows(ARCH)).toHaveLength(1);
  });

  it('is told when the neurons come back, once they are low', () => {
    expect(opening({ ...ARCH, available: 10 }).screen.line).toBe('You are on the largest plan. Your neurons renew on 10 Jan.');
  });
});

describe('an insider', () => {
  it('opens on what they were given, with no START and the way to more', () => {
    const { view, screen: s } = opening(INSIDER);
    expect(planReader(INSIDER)).toBe('insider');
    expect(view).toBe('offer');
    expect(s).toMatchObject({
      title: 'Maester is yours until 13 Oct 2027',
      action: null,
      terms: null,
      more: true,
      note: 'A plan you buy takes the place of your insider plan.',
    });
  });

  it('can buy a bigger one, told that it takes the place of theirs', () => {
    expect(sizeRows(INSIDER)[0].detail).toBe('YOUR PLAN · until 13 Oct 2027');
    const s = screen(INSIDER, 'sizes', defaultSize(INSIDER));
    expect(s.action?.label).toBe('CHOOSE GRAND MAESTER');
    expect(s.note).toBe('A plan you buy takes the place of your insider plan.');
    expect(s.back).toBe('MAESTER');
  });

  it('is offered nothing on the largest plan', () => {
    const top: PlanOfferFacts = { ...INSIDER, plan: 'archmaester' };
    expect(opening(top).screen).toMatchObject({ title: 'Archmaester is yours until 13 Oct 2027', more: false, note: null, action: null });
    expect(screen(top, 'sizes', defaultSize(top)).action).toBeNull();
  });
});

describe('a slow or failed offering', () => {
  it('draws the whole screen at once, and never a price the store has not quoted', () => {
    const s = opening(NEW, null).screen;
    expect(s).toMatchObject({ title: 'Personal mentor.', line: WALL, more: true });
    expect(s.action?.label).toBe('GET SAMWELL CLOUD');
    expect(s.action?.accessibilityLabel).not.toContain('a month');
    expect(screen(NEW, 'sizes', 'maester', null).terms).toBe('Renews monthly. Cancel any time.');
  });
});

describe('a downgrade', () => {
  it('lists the plans below, nearest first, and says when it starts', () => {
    expect(downgradeRows('archmaester').map((row) => row.plan)).toEqual(['grand_maester', 'maester']);
    expect(downgradeRows('maester')).toEqual([]);
    const s = downgradeScreen('maester', '$6');
    expect(s.action?.label).toBe('DOWNGRADE TO MAESTER');
    expect(s.line).toBe('Your current plan stays active until the next renewal.');
    expect(s.terms).toBe('$6 a month from your next renewal. Cancel any time.');
  });
});

describe('the facts', () => {
  const balance = { ...NO_PLAN_BALANCE, plan: 'maester' as const, source: 'subscription' as const, available: 140, grant: 2_500 };

  it('takes the renewal from the store when it is about the plan held', () => {
    const lifecycle = {
      plan: 'maester' as const,
      willRenew: false,
      expiresAt: '2027-01-10T12:00:00Z',
      unsubscribeDetectedAt: null,
      billingIssueDetectedAt: null,
    };
    const facts = planOfferFacts({ plan: 'maester', balance, lifecycle, upgradeAddsNow: false });
    expect(facts).toMatchObject({ insider: false, ending: true, available: 140, grant: 2_500 });
    expect(facts.until).toContain('10');
    expect(planOfferFacts({ plan: 'maester', balance, lifecycle: { ...lifecycle, plan: 'archmaester' }, upgradeAddsNow: false })).toMatchObject({
      until: null,
      ending: false,
    });
  });

  it('knows an insider from the balance, and nobody from no plan', () => {
    const insider = { ...balance, source: 'insider' as const, termEndsAt: '2027-10-13T12:00:00Z' };
    expect(planOfferFacts({ plan: 'maester', balance: insider, lifecycle: null, upgradeAddsNow: false }).insider).toBe(true);
    expect(planReader(planOfferFacts({ plan: null, balance: NO_PLAN_BALANCE, lifecycle: null, upgradeAddsNow: true }))).toBe('new');
  });
});

describe('the words', () => {
  const every = [NEW, MAESTER_LOW, MAESTER, GRAND, ARCH, INSIDER].flatMap((facts) =>
    (['offer', 'sizes'] as const).flatMap((view) => {
      const s = screen(facts, view, defaultSize(facts));
      return [s.title, s.line, s.note, s.terms, s.action?.label, ...sizeRows(facts).map((row) => row.detail)];
    }),
  );

  it('never uses an em dash, and never promises all the brains in the world', () => {
    for (const text of every) {
      expect(text ?? '').not.toContain('—');
      expect(text ?? '').not.toMatch(/all the brains/i);
    }
  });

  it('tells the plans apart by neurons alone', () => {
    for (const plan of PLAN_ORDER) {
      const row = sizeRows(NEW).find((candidate) => candidate.plan === plan);
      expect(row?.detail).toMatch(/messages|× Maester/);
    }
  });
});
