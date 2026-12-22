import { describe, expect, it } from 'vitest';
import { formatCheckedAtPtBr, mapHealthToViewModel } from './healthStatusModel';

describe('healthStatusModel', () => {
  it('maps healthy API and PostgreSQL response to Operacional and Conectado', () => {
    const vm = mapHealthToViewModel(
      {
        status: 'ok',
        service: 'bianchi-finance-api',
        timestamp: '2026-12-21T23:50:12.000Z',
        dependencies: { database: 'up' },
      },
      false,
      false,
    );

    expect(vm.apiLabel).toBe('Operacional');
    expect(vm.apiHealthy).toBe(true);
    expect(vm.dbLabel).toBe('Conectado');
    expect(vm.dbHealthy).toBe(true);
    expect(vm.checkedAtLabel).toMatch(/^\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}:\d{2}$/);
  });

  it('maps degraded response when database is down', () => {
    const vm = mapHealthToViewModel(
      {
        status: 'degraded',
        service: 'bianchi-finance-api',
        timestamp: '2026-12-21T23:50:12.000Z',
        dependencies: { database: 'down' },
      },
      false,
      false,
    );

    expect(vm.apiLabel).toBe('Degradado');
    expect(vm.apiHealthy).toBe(false);
    expect(vm.dbLabel).toBe('Desconectado');
    expect(vm.dbHealthy).toBe(false);
  });

  it('handles invalid timestamp safely', () => {
    expect(formatCheckedAtPtBr('not-a-date')).toBe('Indisponível');
  });
});
