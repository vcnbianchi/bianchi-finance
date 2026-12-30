import { describe, expect, it } from 'vitest';
import { formatCheckedAtPtBr, mapHealthToViewModel } from './healthStatusModel.js';

describe('healthStatusModel', () => {
  it('maps healthy API, PostgreSQL, and Storage response to Operacional and Conectado', () => {
    const vm = mapHealthToViewModel(
      {
        status: 'ok',
        service: 'bianchi-finance-api',
        timestamp: '2026-12-21T23:50:12.000Z',
        dependencies: { database: 'up', storage: 'up' },
      },
      false,
      false,
    );

    expect(vm.apiLabel).toBe('Operacional');
    expect(vm.apiHealthy).toBe(true);
    expect(vm.dbLabel).toBe('Conectado');
    expect(vm.dbHealthy).toBe(true);
    expect(vm.storageLabel).toBe('Conectado');
    expect(vm.storageHealthy).toBe(true);
    expect(vm.checkedAtLabel).toMatch(/^\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}:\d{2}$/);
  });

  it('maps degraded response when database is down while storage is up', () => {
    const vm = mapHealthToViewModel(
      {
        status: 'degraded',
        service: 'bianchi-finance-api',
        timestamp: '2026-12-21T23:50:12.000Z',
        dependencies: { database: 'down', storage: 'up' },
      },
      false,
      false,
    );

    expect(vm.apiLabel).toBe('Degradado');
    expect(vm.apiHealthy).toBe(false);
    expect(vm.dbLabel).toBe('Desconectado');
    expect(vm.dbHealthy).toBe(false);
    expect(vm.storageLabel).toBe('Conectado');
    expect(vm.storageHealthy).toBe(true);
  });

  it('maps degraded response when storage is down while database is up', () => {
    const vm = mapHealthToViewModel(
      {
        status: 'degraded',
        service: 'bianchi-finance-api',
        timestamp: '2026-12-21T23:50:12.000Z',
        dependencies: { database: 'up', storage: 'down' },
      },
      false,
      false,
    );

    expect(vm.apiLabel).toBe('Degradado');
    expect(vm.apiHealthy).toBe(false);
    expect(vm.dbLabel).toBe('Conectado');
    expect(vm.dbHealthy).toBe(true);
    expect(vm.storageLabel).toBe('Desconectado');
    expect(vm.storageHealthy).toBe(false);
  });

  it('treats malformed/error payloads without dependencies as unavailable without throwing', () => {
    const vm = mapHealthToViewModel(
      { error: 'Erro interno', code: 'INTERNAL_ERROR' } as unknown as Parameters<typeof mapHealthToViewModel>[0],
      false,
      false,
    );

    expect(vm.apiLabel).toBe('Indisponível');
    expect(vm.apiHealthy).toBe(false);
    expect(vm.dbHealthy).toBe(false);
    expect(vm.storageHealthy).toBe(false);
  });

  it('handles invalid timestamp safely', () => {
    expect(formatCheckedAtPtBr('not-a-date')).toBe('Indisponível');
  });
});
