import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE } from './index.js';

describe('shared constants', () => {
  it('defines BRL and pt-BR defaults for v1', () => {
    expect(DEFAULT_CURRENCY_CODE).toBe('BRL');
    expect(DEFAULT_LOCALE).toBe('pt-BR');
  });
});
