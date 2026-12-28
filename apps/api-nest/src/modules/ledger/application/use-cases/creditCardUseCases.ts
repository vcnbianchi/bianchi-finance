import type { CardBrand, CreditCardDto, StatementDto } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import { CreditCard } from '../../domain/entities/creditCard.js';
import type { Statement } from '../../domain/entities/statement.js';
import type { CreditCardRepository } from '../../domain/repositories/creditCardRepository.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import {
  resolveStatementCycleForDate,
  type StatementTotals,
} from '../../domain/services/statementCycle.js';
import type { LedgerStatementReconciler } from '../services/ledgerBalanceService.js';

function toCreditCardDto(card: CreditCard): CreditCardDto {
  return {
    id: card.id,
    name: card.name,
    brand: card.brand,
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    currencyCode: card.currencyCode,
    archivedAt: card.archivedAt ? card.archivedAt.toISOString() : null,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}

function toStatementDto(statement: Statement, totals?: StatementTotals): StatementDto {
  return {
    id: statement.id,
    creditCardId: statement.creditCardId,
    referenceYear: statement.referenceYear,
    referenceMonth: statement.referenceMonth,
    closingDate: statement.closingDate,
    dueDate: statement.dueDate,
    status: totals?.status ?? statement.status,
    totalExpensesCents: totals?.totalExpensesCents ?? 0,
    refundCreditsCents: totals?.refundCreditsCents ?? 0,
    paidAmountCents: totals?.paidAmountCents ?? 0,
    remainingBalanceCents: totals?.remainingBalanceCents ?? 0,
    createdAt: statement.createdAt.toISOString(),
  };
}

export class ListCreditCardsUseCase {
  constructor(private readonly creditCardRepository: CreditCardRepository) {}

  public async execute(ownerUserId: string): Promise<CreditCardDto[]> {
    const cards = await this.creditCardRepository.findAllByOwner(ownerUserId);
    return cards.map(toCreditCardDto);
  }
}

export interface CreateCreditCardInput {
  ownerUserId: string;
  name: string;
  brand: CardBrand;
  closingDay: number;
  dueDay: number;
}

export class CreateCreditCardUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly statementRepository: StatementRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateCreditCardInput): Promise<CreditCardDto> {
    const now = this.clock.now();
    const todayIso = this.clock.todayIsoBrt();
    const card = CreditCard.create({
      ownerUserId: input.ownerUserId,
      name: input.name,
      brand: input.brand,
      closingDay: input.closingDay,
      dueDay: input.dueDay,
      now,
    });

    const cycle = resolveStatementCycleForDate(todayIso, card.closingDay, card.dueDay);

    const created = await this.unitOfWork.runInTransaction(async () => {
      const persisted = await this.creditCardRepository.create(card);
      await this.statementRepository.ensureForCycles(persisted.id, input.ownerUserId, [cycle]);
      return persisted;
    });

    return toCreditCardDto(created);
  }
}

export interface UpdateCreditCardInput {
  ownerUserId: string;
  creditCardId: string;
  name?: string;
  brand?: CardBrand;
  closingDay?: number;
  dueDay?: number;
}

export class UpdateCreditCardUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateCreditCardInput): Promise<CreditCardDto> {
    const existing = await this.creditCardRepository.findByIdAndOwner(
      input.creditCardId,
      input.ownerUserId,
    );
    if (!existing) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const saved = await this.creditCardRepository.save(existing.update(input, this.clock.now()));
    return toCreditCardDto(saved);
  }
}

export class ArchiveCreditCardUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, creditCardId: string): Promise<CreditCardDto> {
    const existing = await this.creditCardRepository.findByIdAndOwner(creditCardId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const saved = await this.creditCardRepository.save(existing.archive(this.clock.now()));
    return toCreditCardDto(saved);
  }
}

export class UnarchiveCreditCardUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, creditCardId: string): Promise<CreditCardDto> {
    const existing = await this.creditCardRepository.findByIdAndOwner(creditCardId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const saved = await this.creditCardRepository.save(existing.unarchive(this.clock.now()));
    return toCreditCardDto(saved);
  }
}

export class ListCardStatementsUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly statementRepository: StatementRepository,
    private readonly statementReconciler: LedgerStatementReconciler,
  ) {}

  public async execute(ownerUserId: string, creditCardId: string): Promise<StatementDto[]> {
    const card = await this.creditCardRepository.findByIdAndOwner(creditCardId, ownerUserId);
    if (!card) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const statements = await this.statementRepository.findByCardAndOwner(card.id, ownerUserId);
    const totalsMap = await this.statementReconciler.getStatementTotalsMap(
      ownerUserId,
      statements.map((s) => s.id),
    );

    return statements.map((stmt) => toStatementDto(stmt, totalsMap.get(stmt.id)));
  }
}
