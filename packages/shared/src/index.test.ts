import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_LOCALE,
  formatCentsBrl,
  formatIsoDateBr,
  maskBrlCurrencyInput,
  parseBrlInputToCents,
} from './index.js';

describe('shared constants and BRL helpers', () => {
  it('defines BRL and pt-BR defaults for v1', () => {
    expect(DEFAULT_CURRENCY_CODE).toBe('BRL');
    expect(DEFAULT_LOCALE).toBe('pt-BR');
  });

  it('formats integer cents to pt-BR BRL currency', () => {
    const formatted = formatCentsBrl(123456);
    expect(formatted).toContain('1.234,56');
    expect(formatted).toContain('R$');
  });

  it('parses pt-BR and decimal strings into exact integer cents without float drift', () => {
    expect(parseBrlInputToCents('1.234,56')).toBe(123456);
    expect(parseBrlInputToCents('R$ 50,00')).toBe(5000);
    expect(parseBrlInputToCents('-10,05')).toBe(-1005);
    expect(parseBrlInputToCents('19.99')).toBe(1999);
    expect(parseBrlInputToCents('0,10')! + parseBrlInputToCents('0,20')!).toBe(30);
    expect(parseBrlInputToCents('0')).toBe(0);
    expect(parseBrlInputToCents('abc')).toBeNull();
    expect(parseBrlInputToCents('10,123')).toBeNull();
  });

  it('masks typed digits into pt-BR BRL currency with thousands separators', () => {
    const masked = maskBrlCurrencyInput('R$ 250000');
    expect(masked.cents).toBe(250000);
    expect(masked.formatted).toContain('2.500,00');
    expect(maskBrlCurrencyInput('-123456').cents).toBe(-123456);
    expect(maskBrlCurrencyInput('').cents).toBe(0);
  });

  it('formats ISO dates as pt-BR DD/MM/YYYY', () => {
    expect(formatIsoDateBr('2026-03-08')).toBe('08/03/2026');
    expect(formatIsoDateBr('invalid')).toBe('invalid');
  });
});
