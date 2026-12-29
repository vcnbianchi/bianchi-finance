import { ANONYMIZED_USER_LABEL } from '@bianchi-finance/shared';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared/domain/errors/domainError.js';
import { RecordAuditEntryUseCase } from './application/use-cases/recordAuditEntryUseCase.js';
import { anonymizeAuditChanges } from './domain/services/auditAnonymizer.js';
import { InMemoryAuditEntryRepository } from './infrastructure/repositories/inMemoryAuditEntryRepository.js';

describe('Audit Module — RecordAuditEntryUseCase (unit, in-memory)', () => {
  it('appends a validated audit entry without touching the database', async () => {
    const repository = new InMemoryAuditEntryRepository();
    const useCase = new RecordAuditEntryUseCase(repository);

    await useCase.execute({
      entityType: 'transaction',
      entityId: '11111111-1111-4111-8111-111111111111',
      transactionId: '11111111-1111-4111-8111-111111111111',
      actorUserId: '22222222-2222-4222-8222-222222222222',
      action: 'transaction_shared',
      changes: {
        description: { before: 'Almoço', after: 'Almoço compartilhado' },
      },
    });

    const entries = await repository.findByTransactionId('11111111-1111-4111-8111-111111111111');
    expect(entries).toHaveLength(1);
    expect(entries[0]?.action).toBe('transaction_shared');
    expect(entries[0]?.actorUserId).toBe('22222222-2222-4222-8222-222222222222');
  });

  it('rejects empty entityId or actorUserId with ValidationError', async () => {
    const repository = new InMemoryAuditEntryRepository();
    const useCase = new RecordAuditEntryUseCase(repository);

    await expect(
      useCase.execute({
        entityType: 'transaction',
        entityId: '   ',
        actorUserId: '22222222-2222-4222-8222-222222222222',
        action: 'transaction_shared',
        changes: {},
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(repository.listAll()).toHaveLength(0);
  });

  it('scrubs deleted user PII from audit changes cleanly', () => {
    const { changed, next } = anonymizeAuditChanges(
      {
        ownerPrivate: { financialAccountId: { before: 'acc-1', after: 'acc-2' } },
        shares: [
          {
            shareId: 's1',
            participantUserId: 'u-del',
            displayName: 'Alice Secret',
            invitedEmail: 'alice@example.com',
            role: 'owner',
            visibilityScope: 'full',
            shareAmountCentsBefore: null,
            shareAmountCentsAfter: 5000,
          },
        ],
      },
      'u-del',
      'alice secret',
      'alice@example.com',
      true,
    );

    expect(changed).toBe(true);
    expect(next.ownerPrivate).toBeUndefined();
    expect(next.shares![0]!.displayName).toBe(ANONYMIZED_USER_LABEL);
    expect(next.shares![0]!.participantUserId).toBeNull();
    expect(next.shares![0]!.invitedEmail).toBeUndefined();
  });
});
