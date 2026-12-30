import {
  DEFAULT_TIMEZONE,
  type DashboardStatementSummaryDto,
  type StatementDto,
  type StatementStatus,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import type { UserDirectoryPort } from '../../../auth/index.js';
import type { CardPort, StatementCycleInfo } from '../../../cards/index.js';
import type { Statement, StatementTotals } from '../../domain/entities/statement.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import type { StatementFlowRegistry, StatementPort, StatementSummary } from '../ports/statementPort.js';

function toSummary(stmt: Statement): StatementSummary {
  return {
    id: stmt.id,
    creditCardId: stmt.creditCardId,
    ownerUserId: stmt.ownerUserId,
    referenceYear: stmt.referenceYear,
    referenceMonth: stmt.referenceMonth,
    closingDate: stmt.closingDate,
    dueDate: stmt.dueDate,
    status: stmt.status,
  };
}

function toStatementDto(statement: Statement, currencyCode: string, totals?: StatementTotals): StatementDto {
  return {
    id: statement.id,
    creditCardId: statement.creditCardId,
    referenceYear: statement.referenceYear,
    referenceMonth: statement.referenceMonth,
    closingDate: statement.closingDate,
    dueDate: statement.dueDate,
    status: totals?.status ?? statement.status,
    currencyCode,
    totalExpensesCents: totals?.totalExpensesCents ?? 0,
    refundCreditsCents: totals?.refundCreditsCents ?? 0,
    paidAmountCents: totals?.paidAmountCents ?? 0,
    remainingBalanceCents: totals?.remainingBalanceCents ?? 0,
    createdAt: statement.createdAt.toISOString(),
  };
}

export class StatementService implements StatementPort {
  constructor(
    private readonly statementRepository: StatementRepository,
    private readonly cardPort: CardPort,
    private readonly flowRegistry: StatementFlowRegistry,
    private readonly userDirectoryPort: UserDirectoryPort,
    private readonly clock: Clock,
  ) {}

  public async assertOwned(statementId: string, ownerUserId: string): Promise<StatementSummary> {
    const stmt = await this.statementRepository.findByIdAndOwner(statementId, ownerUserId);
    if (!stmt) {
      throw new NotFoundError('Fatura não encontrada.', 'STATEMENT_NOT_FOUND');
    }
    return toSummary(stmt);
  }

  public async findByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<StatementSummary[]> {
    const rows = await this.statementRepository.findByIdsAndOwner(ids, ownerUserId);
    return rows.map(toSummary);
  }

  public async findCreditCardIdsByStatementIds(statementIds: readonly string[]): Promise<Map<string, string>> {
    if (statementIds.length === 0) return new Map();
    const rows = await this.statementRepository.findByIds(statementIds);
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.id, row.creditCardId);
    }
    return map;
  }

  public async findStatementIdsByCardAndOwner(creditCardId: string, ownerUserId: string): Promise<string[]> {
    const rows = await this.statementRepository.findByCardAndOwner(creditCardId, ownerUserId);
    return rows.map((r) => r.id);
  }

  public async ensureForCycles(
    creditCardId: string,
    ownerUserId: string,
    cycles: readonly StatementCycleInfo[],
  ): Promise<StatementSummary[]> {
    const rows = await this.statementRepository.ensureForCycles(creditCardId, ownerUserId, cycles);
    return rows.map(toSummary);
  }

  public async computeTotalsMap(
    ownerUserId: string,
    stmts: readonly Statement[],
    referenceTimeZone?: string,
  ): Promise<Map<string, StatementTotals>> {
    const result = new Map<string, StatementTotals>();
    if (stmts.length === 0) return result;

    const resolvedTimeZone =
      referenceTimeZone ?? (await this.userDirectoryPort.findById(ownerUserId))?.timezone ?? DEFAULT_TIMEZONE;
    const todayIsoDate = this.clock.todayIsoDate(resolvedTimeZone);
    const flowsMap = await this.flowRegistry.getAggregatedFlows(
      ownerUserId,
      stmts.map((s) => s.id),
    );

    for (const stmt of stmts) {
      const flow = flowsMap.get(stmt.id);
      result.set(
        stmt.id,
        stmt.computeTotals({
          todayIsoDate,
          totalExpensesCents: flow?.totalExpensesCents ?? 0,
          refundCreditsCents: flow?.refundCreditsCents ?? 0,
          paidAmountCents: flow?.paidAmountCents ?? 0,
        }),
      );
    }

    return result;
  }

  public async reconcileStatuses(
    statementIds: readonly string[],
    ownerUserId: string,
    referenceTimeZone?: string,
  ): Promise<Map<string, StatementStatus>> {
    const uniqueIds = Array.from(new Set(statementIds));
    const nextStatusById = new Map<string, StatementStatus>();
    if (uniqueIds.length === 0) return nextStatusById;

    const stmts = await this.statementRepository.findByIdsAndOwner(uniqueIds, ownerUserId);
    const totalsMap = await this.computeTotalsMap(ownerUserId, stmts, referenceTimeZone);

    const idsToUpdateByStatus: Record<StatementStatus, string[]> = {
      open: [],
      closed: [],
      paid: [],
    };

    for (const stmt of stmts) {
      const computed = totalsMap.get(stmt.id);
      if (!computed) continue;
      nextStatusById.set(stmt.id, computed.status);
      if (stmt.status !== computed.status) {
        idsToUpdateByStatus[computed.status].push(stmt.id);
      }
    }

    for (const status of ['open', 'closed', 'paid'] as const) {
      const ids = idsToUpdateByStatus[status];
      if (ids.length > 0) {
        await this.statementRepository.updateStatusBulk(ownerUserId, ids, status);
      }
    }

    return nextStatusById;
  }

  public async listDashboardStatementsForMonth(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
    referenceTimeZone?: string,
  ): Promise<DashboardStatementSummaryDto[]> {
    const [stmts, cards] = await Promise.all([
      this.statementRepository.findByOwnerAndPeriod(ownerUserId, referenceYear, referenceMonth),
      this.cardPort.findAllByOwner(ownerUserId),
    ]);
    if (stmts.length === 0) return [];

    const cardsById = new Map(cards.map((c) => [c.id, c]));
    const totalsMap = await this.computeTotalsMap(ownerUserId, stmts, referenceTimeZone);

    const summaries: DashboardStatementSummaryDto[] = [];
    for (const stmt of stmts) {
      const card = cardsById.get(stmt.creditCardId);
      if (!card) continue;
      const totals = totalsMap.get(stmt.id);
      if (!totals) continue;

      if (card.archivedAt !== null && totals.totalExpensesCents <= 0 && totals.paidAmountCents <= 0) {
        continue;
      }

      summaries.push({
        statementId: stmt.id,
        creditCardId: card.id,
        creditCardName: card.name,
        creditCardBrand: card.brand,
        referenceYear: stmt.referenceYear,
        referenceMonth: stmt.referenceMonth,
        closingDate: stmt.closingDate,
        dueDate: stmt.dueDate,
        status: totals.status,
        currencyCode: card.currencyCode,
        totalExpensesCents: totals.totalExpensesCents,
        refundCreditsCents: totals.refundCreditsCents,
        paidAmountCents: totals.paidAmountCents,
        remainingBalanceCents: totals.remainingBalanceCents,
      });
    }

    summaries.sort((a, b) => {
      const dueCmp = a.dueDate.localeCompare(b.dueDate);
      if (dueCmp !== 0) return dueCmp;
      return a.creditCardName.localeCompare(b.creditCardName);
    });

    return summaries;
  }
}

export class ListCardStatementsUseCase {
  constructor(
    private readonly cardPort: CardPort,
    private readonly statementRepository: StatementRepository,
    private readonly statementService: StatementService,
  ) {}

  public async execute(ownerUserId: string, cardId: string, referenceTimeZone?: string): Promise<StatementDto[]> {
    const card = await this.cardPort.assertOwned(cardId, ownerUserId);
    const statements = await this.statementRepository.findByCardAndOwner(card.id, ownerUserId);
    const totalsMap = await this.statementService.computeTotalsMap(ownerUserId, statements, referenceTimeZone);
    return statements.map((stmt) => toStatementDto(stmt, card.currencyCode, totalsMap.get(stmt.id)));
  }
}

export class EnsureInitialCardStatementUseCase {
  constructor(private readonly statementRepository: StatementRepository) {}

  public async execute(cardId: string, ownerUserId: string, initialCycle: StatementCycleInfo): Promise<void> {
    await this.statementRepository.ensureForCycles(cardId, ownerUserId, [initialCycle]);
  }
}

export class CleanupUserStatementsUseCase {
  constructor(private readonly statementRepository: StatementRepository) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.statementRepository.deleteAllByOwner(ownerUserId);
  }
}
