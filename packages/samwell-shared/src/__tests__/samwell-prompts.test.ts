import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SAMWELL_CHARACTER, SAMWELL_CHARACTER_COMPACT } from '../character';
import { GoalProposalModelSchema } from '../compass';
import { COMPASS_GUIDE, COMPASS_SYSTEM_PROMPT } from '../compass-prompts';
import { COMPASS_TOOL_NAMES, proposeGoalTool } from '../compass-tools';
import { DISCOVERY_TOOL_NAMES, SAMWELL_DISCOVERY_TOOL_PROMPT } from '../discovery-tools';
import { SAMWELL_MOMENTS_PROMPT } from '../moments';
import {
  SAMWELL_JOURNEY_TOOL_PROMPT,
  SAMWELL_SYSTEM_PROMPT,
  SAMWELL_SYSTEM_PROMPT_COMPACT,
  SAMWELL_SYSTEM_PROMPT_NO_TOOLS,
} from '../persona';

const EVERY_PROMPT = {
  SAMWELL_CHARACTER,
  SAMWELL_CHARACTER_COMPACT,
  COMPASS_SYSTEM_PROMPT,
  SAMWELL_DISCOVERY_TOOL_PROMPT,
  SAMWELL_MOMENTS_PROMPT,
  SAMWELL_JOURNEY_TOOL_PROMPT,
  SAMWELL_SYSTEM_PROMPT,
  SAMWELL_SYSTEM_PROMPT_COMPACT,
  SAMWELL_SYSTEM_PROMPT_NO_TOOLS,
};

describe("Samwell's prompts", () => {
  it('model the punctuation he is told to use', () => {
    for (const [name, prompt] of Object.entries(EVERY_PROMPT)) {
      expect(prompt.includes('—'), name).toBe(false);
    }
  });

  it('carry what to do in a crisis on every engine, not only the cloud', () => {
    for (const character of [SAMWELL_CHARACTER, SAMWELL_CHARACTER_COMPACT]) {
      expect(character).toContain('crisis line');
      expect(character).toContain('You are an AI');
    }
  });

  it('do not reward coming back for its own sake', () => {
    for (const character of [SAMWELL_CHARACTER, SAMWELL_CHARACTER_COMPACT]) {
      expect(character).not.toContain('coming back tomorrow');
    }
  });

  it('name only tools Compass really has', () => {
    // Every snake_case word in the goal guide is a tool he is told to call.
    const named = new Set(COMPASS_GUIDE.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []);
    expect(named.size).toBeGreaterThan(3);
    for (const tool of named) expect(COMPASS_TOOL_NAMES.has(tool), tool).toBe(true);
  });

  it('keep the rules that hold while he is only talking', () => {
    for (const rule of ['NO STREAKS', 'PAUSED IS NOT MISSED', 'AN EXPLAINED MISS IS STILL A MISS', 'You never finalize']) {
      expect(COMPASS_GUIDE).toContain(rule);
    }
  });

  it('send the goal manual with the goal tool, and tell him to load it', () => {
    expect(COMPASS_GUIDE).toContain('load propose_goal');
    const fields = JSON.stringify(z.toJSONSchema(GoalProposalModelSchema));
    for (const piece of ['WEEKLY_TARGET or MONTHLY_TARGET when the COUNT matters', 'The schedule already counts how many', 'ACCUMULATES']) {
      expect(fields).toContain(piece);
    }
    // Some providers refuse a tool description longer than this.
    expect(proposeGoalTool.description.length).toBeLessThan(1024);
  });

  it('tell him to act only with the discovery tools he is given', () => {
    for (const tool of DISCOVERY_TOOL_NAMES) expect(SAMWELL_DISCOVERY_TOOL_PROMPT).toContain(tool);
  });
});
