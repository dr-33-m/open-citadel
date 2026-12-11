import { describe, expect, it } from 'vitest';

import { modelsThatSee } from '../chat/vision.js';

const model = (id: string, ...capabilities: ('text' | 'vision' | 'tools')[]) => ({ id, capabilities });

describe('modelsThatSee', () => {
  it('names the models that read images and call tools', () => {
    const catalogue = [
      model('a/sees', 'text', 'vision', 'tools'),
      model('b/blind', 'text', 'tools'),
      model('c/no-tools', 'text', 'vision'),
    ];
    expect(modelsThatSee(catalogue, 'a/sees')).toEqual(['a/sees']);
  });

  it('is never empty, which the router would read as no limit at all', () => {
    expect(modelsThatSee([], 'z-ai/glm-5.3-flash')).toEqual(['z-ai/glm-5.3-flash']);
  });
});
