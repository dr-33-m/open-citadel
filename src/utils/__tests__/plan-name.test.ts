import { describe, expect, it } from 'vitest';

import { planShortName } from '@/utils/plan-name';

describe('planShortName', () => {
  it('names a plan the way a label has room for', () => {
    expect(planShortName('grand_maester')).toBe('GRAND MAESTER');
    expect(planShortName('archmaester')).toBe('ARCHMAESTER');
  });
});
