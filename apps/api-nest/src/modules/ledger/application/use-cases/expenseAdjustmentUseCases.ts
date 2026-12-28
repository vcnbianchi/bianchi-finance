import type { ExpenseAdjustmentDto, ExpenseAdjustmentKind } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { ExpenseAdjustment } from '../../domain/entities/expenseAdjustment.js';
import {
  EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  type ExpenseAdjustmentRecordedEvent,
} from '../../domain/events/ledgerEvents.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import { resolveStatementCycleForDate } from '../../domain/services/statementCycle.js';
import type {
  LedgerStatementReconciler,
  TransactionLinkResolver,
} from '../services/ledgerBalanceService.js';

function toExpenseAdjustmentDto(adjustment: ExpenseAdjustment): ExpenseAdjustmentDto {
  return {
    id: adjustment.id,
    originalTransactionId: adjustment.originalTransactionId,
    kind: adjustment.kind,
    description: adjustment.description,
    amountCents: adjustment.amountCents,
    currencyCode: adjustment.currencyCode,
    occurredOn: adjustment.occurredOn,
    financialAccountId: adjustment.financialAccountId,
    creditCardId: adjustment.creditCardId,
    statementId: adjustment.statementId,
    createdAt: adjustment.createdAt.toISOString(),
  };
}

export class ListExpenseAdjustmentsUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
  ) {}

  public async execute(
    ownerUserId: string,
    transactionId: string,
  ): Promise<ExpenseAdjustmentDto[]> {
    const tx = await this.transactionRepository.findActiveByIdAndOwner(transactionId, ownerUserId);
    if (!tx) {
      throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
    }

    const rows = await this.adjustmentRepository.findByTransactionIdAndOwner(tx.id, ownerUserId);
    return rows.map(toExpenseAdjustmentDto);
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
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly statementRepository: StatementRepository,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly statementReconciler: LedgerStatementReconciler,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateExpenseAdjustmentInput): Promise<ExpenseAdjustmentDto> {
    const created = await this.unitOfWork.runInTransaction(async () => {
      const origTx = await this.transactionRepository.findByIdAndOwnerForUpdate(
        input.transactionId,
        input.ownerUserId,
      );
      if (!origTx) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      if (origTx.isCancelled()) {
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

      const totalsMap = await this.adjustmentRepository.getTotalsByTransactionIds(
        input.ownerUserId,
        [origTx.id],
      );
      const totals = totalsMap.get(origTx.id);
      const existingRefundsCents = totals?.refundedCents ?? 0;
      const existingReimbursementsCents = totals?.reimbursedCents ?? 0;
      const totalAdjustedCents = existingRefundsCents + existingReimbursementsCents;

      if (totalAdjustedCents + input.amountCents > origTx.amountCents) {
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
        await this.linkResolver.assertAccountOwned(input.financialAccountId, input.ownerUserId);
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
          await this.linkResolver.assertAccountOwned(input.financialAccountId, input.ownerUserId);
          targetFinancialAccountId = input.financialAccountId;
        } else if (input.statementId) {
          const stmt = await this.statementRepository.findByIdAndOwner(
            input.statementId,
            input.ownerUserId,
          );
          if (!stmt) {
            throw new NotFoundError(
              'Fatura de destino do estorno não encontrada.',
              'REFUND_STATEMENT_NOT_FOUND',
            );
          }
          targetStatementId = stmt.id;
          targetCreditCardId = stmt.creditCardId;
        } else if (input.creditCardId) {
          const card = await this.linkResolver.assertCreditCardOwned(
            input.creditCardId,
            input.ownerUserId,
          );
          const cycle = resolveStatementCycleForDate(
            input.occurredOn,
            card.closingDay,
            card.dueDay,
          );
          const [ensured] = await this.statementRepository.ensureForCycles(
            card.id,
            input.ownerUserId,
            [cycle],
          );
          targetStatementId = ensured!.id;
          targetCreditCardId = card.id;
        } else if (origTx.statementId) {
          const stmt = await this.statementRepository.findByIdAndOwner(
            origTx.statementId,
            input.ownerUserId,
          );
          targetStatementId = stmt?.id ?? null;
          targetCreditCardId = stmt?.creditCardId ?? null;
        } else if (origTx.financialAccountId) {
          targetFinancialAccountId = origTx.financialAccountId;
        }

        if (!targetFinancialAccountId && !targetStatementId) {
          throw new ValidationError(
            'Selecione a conta financeira ou fatura de cartão para creditar o estorno.',
            'MISSING_REFUND_DESTINATION',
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
        occurredOn: input.occurredOn,
        financialAccountId: targetFinancialAccountId,
        creditCardId: targetCreditCardId,
        statementId: targetStatementId,
        now,
      });

      // Notify Sharing (Fatia 4) inside the same ACID transaction without coupling Ledger -> Sharing (ADR-0005).
      const event: ExpenseAdjustmentRecordedEvent = {
        name: EXPENSE_ADJUSTMENT_RECORDED_EVENT,
        occurredAt: now,
        payload: {
          actorUserId: input.ownerUserId,
          transactionId: origTx.id,
          isSharedTransaction: origTx.isShared(),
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
        await this.statementReconciler.reconcileStatuses([targetStatementId], input.ownerUserId);
      }

      return persisted;
    });

    return toExpenseAdjustmentDto(created);
  }
}
