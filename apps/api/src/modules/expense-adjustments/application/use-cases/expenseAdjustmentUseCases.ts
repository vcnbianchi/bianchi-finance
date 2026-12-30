import { safeAddCents, type ExpenseAdjustmentDto, type ExpenseAdjustmentKind } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { assertDomainSameCurrency } from '../../../../shared/domain/value-objects/moneyCents.js';
import type { AccountPort } from '../../../accounts/index.js';
import type { CardPort } from '../../../cards/index.js';
import type { StatementPort } from '../../../statements/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import { ExpenseAdjustment } from '../../domain/entities/expenseAdjustment.js';
import {
  EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  type ExpenseAdjustmentRecordedEvent,
} from '../../domain/events/expenseAdjustmentEvents.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';

function toExpenseAdjustmentDto(adjustment: ExpenseAdjustment, creditCardId: string | null): ExpenseAdjustmentDto {
  return {
    id: adjustment.id,
    originalTransactionId: adjustment.originalTransactionId,
    kind: adjustment.kind,
    description: adjustment.description,
    amountCents: adjustment.amountCents,
    currencyCode: adjustment.currencyCode,
    occurredOn: adjustment.occurredOn,
    financialAccountId: adjustment.financialAccountId,
    creditCardId,
    statementId: adjustment.statementId,
    createdAt: adjustment.createdAt.toISOString(),
  };
}

export class ListExpenseAdjustmentsUseCase {
  constructor(
    private readonly transactionPort: TransactionPort,
    private readonly statementPort: StatementPort,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
  ) {}

  public async execute(ownerUserId: string, transactionId: string): Promise<ExpenseAdjustmentDto[]> {
    const tx = await this.transactionPort.findActiveByIdAndOwner(transactionId, ownerUserId);
    if (!tx) {
      throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
    }

    const rows = await this.adjustmentRepository.findByTransactionIdAndOwner(tx.id, ownerUserId);
    const stmtIds = rows.map((r) => r.statementId).filter((id): id is string => id !== null);
    const cardByStmtId =
      stmtIds.length > 0
        ? await this.statementPort.findCreditCardIdsByStatementIds(stmtIds)
        : new Map<string, string>();

    return rows.map((row) =>
      toExpenseAdjustmentDto(row, row.statementId ? (cardByStmtId.get(row.statementId) ?? null) : null),
    );
  }
}

export interface CreateExpenseAdjustmentInput {
  ownerUserId: string;
  transactionId: string;
  kind: ExpenseAdjustmentKind;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
}

export class CreateExpenseAdjustmentUseCase {
  constructor(
    private readonly transactionPort: TransactionPort,
    private readonly accountPort: AccountPort,
    private readonly cardPort: CardPort,
    private readonly statementPort: StatementPort,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateExpenseAdjustmentInput): Promise<ExpenseAdjustmentDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const origTx = await this.transactionPort.findByIdAndOwnerForUpdate(input.transactionId, input.ownerUserId);
      if (!origTx) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      if (origTx.cancelledAt !== null) {
        throw new ConflictError(
          'Não é possível registrar estorno ou reembolso em uma transação cancelada.',
          'ADJUSTMENT_ON_CANCELLED_TRANSACTION',
        );
      }

      if (origTx.type !== 'expense') {
        throw new ValidationError(
          'Estornos e reembolsos só podem ser vinculados a despesas.',
          'ADJUSTMENT_REQUIRES_EXPENSE',
        );
      }

      const totalsMap = await this.adjustmentRepository.getTotalsByTransactionIds(input.ownerUserId, [origTx.id]);
      const totals = totalsMap.get(origTx.id);
      const existingRefundsCents = totals?.refundedCents ?? 0;
      const existingReimbursementsCents = totals?.reimbursedCents ?? 0;
      const totalAdjustedCents = safeAddCents(existingRefundsCents, existingReimbursementsCents);

      if (safeAddCents(totalAdjustedCents, input.amountCents) > origTx.amountCents) {
        throw new ValidationError(
          'A soma de estornos e reembolsos não pode ultrapassar o valor original da despesa.',
          'ADJUSTMENT_EXCEEDS_ORIGINAL_AMOUNT',
        );
      }

      let targetFinancialAccountId: string | null = null;
      let targetStatementId: string | null = null;
      let targetCreditCardId: string | null = null;

      if (input.kind === 'reimbursement') {
        if (input.creditCardId || input.statementId) {
          throw new ValidationError(
            'Reembolsos de terceiros devem ser creditados em uma conta financeira, não em cartão de crédito.',
            'INVALID_REIMBURSEMENT_DESTINATION',
          );
        }
        if (!input.financialAccountId) {
          throw new ValidationError(
            'Selecione a conta financeira onde o reembolso foi recebido.',
            'MISSING_REIMBURSEMENT_ACCOUNT',
          );
        }
        const account = await this.accountPort.assertOwned(input.financialAccountId, input.ownerUserId);
        assertDomainSameCurrency(
          origTx.currencyCode,
          account.currencyCode,
          'A conta de recebimento do reembolso deve possuir a mesma moeda da despesa original.',
        );
        targetFinancialAccountId = input.financialAccountId;
      } else {
        const explicitDestinations = [
          Boolean(input.financialAccountId),
          Boolean(input.statementId),
          Boolean(input.creditCardId),
        ].filter(Boolean).length;

        if (explicitDestinations > 1) {
          throw new ValidationError(
            'Informe apenas um destino para o estorno: conta financeira, cartão de crédito ou fatura.',
            'AMBIGUOUS_REFUND_DESTINATION',
          );
        }

        if (input.financialAccountId) {
          const account = await this.accountPort.assertOwned(input.financialAccountId, input.ownerUserId);
          assertDomainSameCurrency(
            origTx.currencyCode,
            account.currencyCode,
            'A conta de estorno deve possuir a mesma moeda da despesa original.',
          );
          targetFinancialAccountId = input.financialAccountId;
        } else if (input.statementId) {
          const stmt = await this.statementPort.assertOwned(input.statementId, input.ownerUserId);
          const card = await this.cardPort.assertOwned(stmt.creditCardId, input.ownerUserId);
          assertDomainSameCurrency(
            origTx.currencyCode,
            card.currencyCode,
            'O cartão da fatura de estorno deve possuir a mesma moeda da despesa original.',
          );
          targetStatementId = stmt.id;
          targetCreditCardId = stmt.creditCardId;
        } else if (input.creditCardId) {
          const card = await this.cardPort.assertOwned(input.creditCardId, input.ownerUserId);
          assertDomainSameCurrency(
            origTx.currencyCode,
            card.currencyCode,
            'O cartão de estorno deve possuir a mesma moeda da despesa original.',
          );
          const cycle = card.billingCycle.resolveCycleForDate(input.occurredOn);
          const [ensured] = await this.statementPort.ensureForCycles(card.id, input.ownerUserId, [cycle]);
          targetStatementId = ensured!.id;
          targetCreditCardId = card.id;
        } else if (origTx.statementId) {
          const stmt = await this.statementPort.assertOwned(origTx.statementId, input.ownerUserId);
          targetStatementId = stmt.id;
          targetCreditCardId = stmt.creditCardId;
        } else if (origTx.financialAccountId) {
          targetFinancialAccountId = origTx.financialAccountId;
        }

        if (!targetFinancialAccountId && !targetStatementId) {
          throw new ValidationError(
            'Selecione a conta financeira ou fatura de cartão para creditar o estorno.',
            'INVALID_REFUND_DESTINATION',
          );
        }
      }

      const now = this.clock.now();
      const entity = ExpenseAdjustment.create({
        ownerUserId: input.ownerUserId,
        originalTransactionId: origTx.id,
        kind: input.kind,
        description: input.description,
        amountCents: input.amountCents,
        currencyCode: origTx.currencyCode,
        occurredOn: input.occurredOn,
        financialAccountId: targetFinancialAccountId,
        creditCardId: targetCreditCardId,
        statementId: targetStatementId,
        now,
      });

      const event: ExpenseAdjustmentRecordedEvent = {
        name: EXPENSE_ADJUSTMENT_RECORDED_EVENT,
        occurredAt: now,
        payload: {
          actorUserId: input.ownerUserId,
          transactionId: origTx.id,
          isSharedTransaction: origTx.splitRule !== null,
          kind: input.kind,
          amountCents: input.amountCents,
          grossAmountCents: origTx.amountCents,
          existingRefundsCents,
          existingReimbursementsCents,
        },
      };
      await this.eventBus.publish(event);

      const persisted = await this.adjustmentRepository.create(entity);

      if (targetStatementId) {
        await this.statementPort.reconcileStatuses([targetStatementId], input.ownerUserId);
      }

      return toExpenseAdjustmentDto(persisted, targetCreditCardId);
    });
  }
}

export class CleanupUserExpenseAdjustmentsUseCase {
  constructor(private readonly adjustmentRepository: ExpenseAdjustmentRepository) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.adjustmentRepository.deleteAllByOwner(ownerUserId);
  }

  public async deleteForPreservedTransactions(ownerUserId: string, transactionIds: readonly string[]): Promise<void> {
    await this.adjustmentRepository.deleteByOwnerAndTransactionIds(ownerUserId, transactionIds);
  }
}
