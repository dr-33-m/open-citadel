import { describe, expect, it } from 'vitest';

import { createThinkingClock } from '../thinking-clock';

function fake() {
  let time = 1_000;
  const clock = createThinkingClock(() => time);
  return { clock, pass: (seconds: number) => (time += seconds * 1000) };
}

describe('createThinkingClock', () => {
  it('has nothing to say before the first thought', () => {
    expect(fake().clock.seconds()).toBeNull();
  });

  it('counts from the first thought, however many follow', () => {
    const { clock, pass } = fake();
    clock.start();
    pass(5);
    clock.start();
    pass(3);
    expect(clock.seconds()).toBe(8);
  });

  it('leaves out the time a card waited for the reader', async () => {
    const { clock, pass } = fake();
    clock.start();
    pass(4);
    const answer = await clock.whileWaiting(async () => {
      pass(90);
      return true;
    });
    pass(2);
    expect(answer).toBe(true);
    expect(clock.seconds()).toBe(6);
  });

  it('stands still while the card is open', async () => {
    const { clock, pass } = fake();
    clock.start();
    pass(4);
    await clock.whileWaiting(async () => {
      pass(30);
      expect(clock.seconds()).toBe(4);
    });
  });

  it('ignores a wait that came before any thought', async () => {
    const { clock, pass } = fake();
    await clock.whileWaiting(async () => pass(60));
    clock.start();
    pass(3);
    expect(clock.seconds()).toBe(3);
  });

  it('still counts the wait out when asking fails', async () => {
    const { clock, pass } = fake();
    clock.start();
    await expect(
      clock.whileWaiting(async () => {
        pass(20);
        throw new Error('no');
      }),
    ).rejects.toThrow('no');
    pass(1);
    expect(clock.seconds()).toBe(1);
  });
});
