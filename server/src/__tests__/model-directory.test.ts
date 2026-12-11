import { CLOUD_MODEL_CATALOG } from 'samwell-shared';
import { afterEach, describe, expect, it } from 'vitest';

import { toKnownModel } from '../model-context.js';
import { findServedModel, modelLabel, rememberModels } from '../model-directory.js';
import { DEFAULT_UTILITY_MODEL_ID, pickUtilityModel } from '../utility-model.js';

const listed = toKnownModel({
  id: 'openai/gpt-6.1-terra',
  canonical_slug: 'openai/gpt-6.1-terra-20261026',
  name: 'OpenAI: GPT-6.1 Terra',
  pricing: { prompt: '0.000001', completion: '0.000005' },
})!;

afterEach(() => rememberModels([]));

describe('naming whoever the router picked', () => {
  it('drops the maker from the name', () => {
    expect(modelLabel('Anthropic: Claude Sonnet 5.5')).toBe('Claude Sonnet 5.5');
    expect(modelLabel('Claude Haiku 5.5')).toBe('Claude Haiku 5.5');
  });

  it('finds a model OpenRouter lists that the server has no row for, dated or not', () => {
    rememberModels([listed]);
    expect(findServedModel('openai/gpt-6.1-terra', [])?.label).toBe('GPT-6.1 Terra');
    expect(findServedModel('openai/gpt-6.1-terra-20261026', [])?.label).toBe('GPT-6.1 Terra');
    expect(findServedModel('openai/gpt-6.1-terra-20991231', [])?.label).toBe('GPT-6.1 Terra');
  });

  it('uses the server’s own rows before the list has been read', () => {
    expect(findServedModel('anthropic/claude-haiku-5.5-20261007', CLOUD_MODEL_CATALOG)?.label).toBe('Claude Haiku 5.5');
  });

  it('keeps a number that is part of the name', () => {
    expect(findServedModel('deepseek/deepseek-v4-pro-0813', CLOUD_MODEL_CATALOG)?.label).toBe('DeepSeek V4 Pro');
  });

  it('does not guess at a model nothing lists', () => {
    expect(findServedModel('someone/new-model', CLOUD_MODEL_CATALOG)).toBeNull();
  });

  it('keeps no price for a model that publishes none', () => {
    const router = toKnownModel({ id: 'openrouter/auto', name: 'Auto Router', pricing: { prompt: '-1', completion: '-1' } });
    expect(router?.pricing).toBeNull();
  });
});

describe('the server’s own model', () => {
  it('is the default unless another is configured', () => {
    expect(pickUtilityModel(null, CLOUD_MODEL_CATALOG)).toBe(DEFAULT_UTILITY_MODEL_ID);
    expect(pickUtilityModel('anthropic/claude-haiku-5.5', CLOUD_MODEL_CATALOG)).toBe('anthropic/claude-haiku-5.5');
  });

  it('can call tools and read images: one known to lack either is passed over', () => {
    const lacking = [
      { id: 'x/no-tools', capabilities: ['text' as const, 'vision' as const] },
      { id: 'x/blind', capabilities: ['text' as const, 'tools' as const] },
    ];
    expect(pickUtilityModel('x/no-tools', lacking)).toBe(DEFAULT_UTILITY_MODEL_ID);
    expect(pickUtilityModel('x/blind', lacking)).toBe(DEFAULT_UTILITY_MODEL_ID);
  });

  it('defaults to a seeded model that calls tools and reads images', () => {
    const row = CLOUD_MODEL_CATALOG.find((model) => model.id === DEFAULT_UTILITY_MODEL_ID);
    expect(row?.capabilities).toEqual(expect.arrayContaining(['tools', 'vision']));
  });
});
