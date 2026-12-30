import {
  ANONYMIZED_USER_LABEL,
  DEFAULT_CURRENCY_CODE,
  safeAddCents,
  type ParticipantBalanceDto,
  type SettlementDirection,
  type SettlementDto,
  type SharedBalancesResponse,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { assertDomainSameCurrency } from '../../../../shared/domain/value-objects/moneyCents.js';
import type { AccountPort } from '../../../accounts/index.js';
import type { UserDirectoryPort } from '../../../auth/index.js';
import type { TransactionSharePort } from '../../../transaction-shares/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import { Settlement } from '../../domain/entities/settlement.js';
import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';
import {
  calculateParticipantBalances,
  type SettlementBalanceContribution,
  type ShareBalanceContribution,
} from '../../domain/services/participantBalanceCalculator.js';
import type { SettlementQueryPort } from '../ports/settlementQueryPort.js';

export class ParticipantBalanceService implements SettlementQueryPort {
  constructor(
    private readonly transactionSharePort: TransactionSharePort,
    private readonly settlementRepository: SettlementRepository,
    private readonly transactionPort: TransactionPort,
    private readonly userDirectoryPort: UserDirectoryPort,
  ) {}

  public async listParticipantBalances(actorUserId: string): Promise<ParticipantBalanceDto[]> {
    return this.loadParticipantBalances(actorUserId);
  }

  public async loadParticipantBalances(actorUserId: string): Promise<ParticipantBalanceDto[]> {
    const [confirmedShares, activeSettlements] = await Promise.all([
      this.transactionSharePort.findConfirmedNonOwnerSharesInvolvingUser(actorUserId),
      this.settlementRepository.findAllActiveBetweenPartiesForUser(actorUserId),
    ]);

    const txIds = Array.from(new Set(confirmedShares.map((s) => s.transactionId)));
    const txMap = await this.transactionPort.findByIds(txIds);

    const shareContributions: ShareBalanceContribution[] = [];
    for (const share of confirmedShares) {
      const tx = txMap.get(share.transactionId);
      if (
        !tx ||
        tx.ownerUserId === null ||
        tx.cancelledAt !== null ||
        tx.splitRule === null ||
        (tx.type !== 'income' && tx.type !== 'expense')
      ) {
        continue;
      }

      shareContributions.push({
        ownerUserId: tx.ownerUserId,
        participantUserId: share.participantUserId,
        transactionType: tx.type,
        confirmedShareAmountCents: share.confirmedShareAmountCents,
        refundedShareAmountCents: share.refundedShareAmountCents,
        currencyCode: tx.currencyCode,
      });
    }

    const settlementContributions: SettlementBalanceContribution[] = activeSettlements
      .filter((s) => s.payerUserId !== null && s.receiverUserId !== null)
      .map((s) => ({
        payerUserId: s.payerUserId!,
        receiverUserId: s.receiverUserId!,
        amountCents: s.amountCents,
        currencyCode: s.currencyCode,
      }));

    const rawBalances = calculateParticipantBalances(actorUserId, shareContributions, settlementContributions);

    if (rawBalances.length === 0) {
      return [];
    }

    const usersById = await this.userDirectoryPort.findByIds(rawBalances.map((b) => b.counterpartyUserId));

    return rawBalances.map((b) => ({
      counterpartyUserId: b.counterpartyUserId,
      counterpartyName: usersById.get(b.counterpartyUserId)?.name ?? ANONYMIZED_USER_LABEL,
      netBalanceCents: b.netBalanceCents,
      currencyCode: b.currencyCode,
    }));
  }

  public async projectSettlements(actorUserId: string, rows: readonly Settlement[]): Promise<SettlementDto[]> {
    if (rows.length === 0) return [];

    const counterpartyIds = Array.from(
      new Set(rows.map((r) => r.counterpartyFor(actorUserId)).filter((id): id is string => id !== null)),
    );

    const usersById = await this.userDirectoryPort.findByIds(counterpartyIds);

    return rows.map((row): SettlementDto => {
      const isPayer = row.isPayer(actorUserId);
      const counterpartyUserId = row.counterpartyFor(actorUserId);
      const counterpartyName = counterpartyUserId
        ? (usersById.get(counterpartyUserId)?.name ?? ANONYMIZED_USER_LABEL)
        : ANONYMIZED_USER_LABEL;

      return {
        id: row.id,
        direction: isPayer ? 'pay' : 'receive',
        counterpartyUserId,
        counterpartyName,
        transactionId: row.transactionId,
        amountCents: row.amountCents,
        currencyCode: row.currencyCode,
        // Strictly project ONLY the authenticated actor's own financial account (SEC-03/SEC-04).
        myFinancialAccountId: isPayer ? row.payerFinancialAccountId : row.receiverFinancialAccountId,
        settledOn: row.settledOn,
        notes: row.notes,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}

export class ListSharedBalancesAndSettlementsUseCase {
  constructor(
    private readonly settlementRepository: SettlementRepository,
    private readonly balanceService: ParticipantBalanceService,
  ) {}

  public async execute(
    actorUserId: string,
    defaultCurrencyCode: string = DEFAULT_CURRENCY_CODE,
  ): Promise<SharedBalancesResponse> {
    const [balances, settlementRows] = await Promise.all([
      this.balanceService.loadParticipantBalances(actorUserId),
      this.settlementRepository.findRecentByParty(actorUserId, 100),
    ]);

    const projectedSettlements = await this.balanceService.projectSettlements(actorUserId, settlementRows);
    const currencyCode = balances[0]?.currencyCode ?? projectedSettlements[0]?.currencyCode ?? defaultCurrencyCode;

    const sameCurrencyBalances = balances.filter((b) => b.currencyCode === currencyCode);
    const totalReceivableCents = sameCurrencyBalances.reduce(
      (sum, item) => (item.netBalanceCents > 0 ? safeAddCents(sum, item.netBalanceCents) : sum),
      0,
    );
    const totalPayableCents = sameCurrencyBalances.reduce(
      (sum, item) => (item.netBalanceCents < 0 ? safeAddCents(sum, Math.abs(item.netBalanceCents)) : sum),
      0,
    );

    return {
      currencyCode,
      totalReceivableCents,
      totalPayableCents,
      balances,
      settlements: projectedSettlements,
    };
  }
}

export interface CreateSettlementInput {
  actorUserId: string;
  direction: SettlementDirection;
  counterpartyUserId: string;
  amountCents: number;
  settledOn: string;
  financialAccountId?: string | null;
  transactionId?: string | null;
  notes?: string | null;
  defaultCurrencyCode?: string;
}

export class CreateSettlementUseCase {
  constructor(
    private readonly transactionSharePort: TransactionSharePort,
    private readonly settlementRepository: SettlementRepository,
    private readonly accountPort: AccountPort,
    private readonly transactionPort: TransactionPort,
    private readonly balanceService: ParticipantBalanceService,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(
    input: CreateSettlementInput,
  ): Promise<{ settlement: SettlementDto; balances: ParticipantBalanceDto[] }> {
    if (input.counterpartyUserId === input.actorUserId) {
      throw new ValidationError('Não é possível registrar um acerto consigo mesmo.', 'SETTLEMENT_SAME_PARTY');
    }

    return this.unitOfWork.runInTransaction(async () => {
      let transactionCurrencyCode: string | null = null;
      if (input.transactionId) {
        // Lock parent transaction row first to serialize against DP-02 removal or logical cancellation.
        const lockedTx = await this.transactionPort.lockByIdForUpdate(input.transactionId);
        if (!lockedTx || lockedTx.cancelledAt !== null) {
          throw new NotFoundError(
            'Transação compartilhada não encontrada para os participantes informados.',
            'SHARED_TRANSACTION_NOT_FOUND',
          );
        }
        transactionCurrencyCode = lockedTx.currencyCode;

        const shares = await this.transactionSharePort.findRelationSnapshotsByTransactionIds([lockedTx.id]);
        const validDirectPair = shares.some(
          (s) =>
            s.role !== 'owner' &&
            s.isActiveParticipant &&
            ((lockedTx.ownerUserId === input.actorUserId && s.participantUserId === input.counterpartyUserId) ||
              (lockedTx.ownerUserId === input.counterpartyUserId && s.participantUserId === input.actorUserId)),
        );

        if (!validDirectPair) {
          throw new NotFoundError(
            'Transação compartilhada não encontrada para os participantes informados.',
            'SHARED_TRANSACTION_NOT_FOUND',
          );
        }
      } else {
        const hasPriorSettlement = await this.settlementRepository.hasAnyBetweenUsers(
          input.actorUserId,
          input.counterpartyUserId,
        );

        if (!hasPriorSettlement) {
          const candidateShares = await this.transactionSharePort.findNonOwnerActiveSharesBetween(
            input.actorUserId,
            input.counterpartyUserId,
          );
          const candidateTxMap = await this.transactionPort.findByIds(candidateShares.map((s) => s.transactionId));
          const hasActiveSharedRelation = candidateShares.some((s) => {
            const tx = candidateTxMap.get(s.transactionId);
            return tx !== undefined && tx.cancelledAt === null;
          });

          if (!hasActiveSharedRelation) {
            throw new NotFoundError(
              'Participante não encontrado em suas transações compartilhadas.',
              'COUNTERPARTY_NOT_FOUND',
            );
          }
        }
      }

      const accountId = input.financialAccountId ?? null;
      let accountCurrencyCode: string | null = null;
      if (accountId !== null) {
        const account = await this.accountPort.assertOwned(accountId, input.actorUserId);
        accountCurrencyCode = account.currencyCode;
      }

      if (transactionCurrencyCode && accountCurrencyCode) {
        assertDomainSameCurrency(
          transactionCurrencyCode,
          accountCurrencyCode,
          'A conta selecionada para o acerto deve possuir a mesma moeda da transação compartilhada.',
        );
      }
      const currencyCode =
        transactionCurrencyCode ?? accountCurrencyCode ?? input.defaultCurrencyCode ?? DEFAULT_CURRENCY_CODE;

      const payerUserId = input.direction === 'pay' ? input.actorUserId : input.counterpartyUserId;
      const receiverUserId = input.direction === 'pay' ? input.counterpartyUserId : input.actorUserId;
      const payerFinancialAccountId = input.direction === 'pay' ? accountId : null;
      const receiverFinancialAccountId = input.direction === 'receive' ? accountId : null;

      const entity = Settlement.create({
        payerUserId,
        receiverUserId,
        transactionId: input.transactionId ?? null,
        amountCents: input.amountCents,
        currencyCode,
        payerFinancialAccountId,
        receiverFinancialAccountId,
        settledOn: input.settledOn,
        notes: input.notes ?? null,
        createdByUserId: input.actorUserId,
        now: this.clock.now(),
      });

      const inserted = await this.settlementRepository.create(entity);
      const [projected] = await this.balanceService.projectSettlements(input.actorUserId, [inserted]);
      const balances = await this.balanceService.loadParticipantBalances(input.actorUserId);

      return {
        settlement: projected!,
        balances,
      };
    });
  }
}

export class UpdateMySettlementAccountUseCase {
  constructor(
    private readonly settlementRepository: SettlementRepository,
    private readonly accountPort: AccountPort,
    private readonly balanceService: ParticipantBalanceService,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  public async execute(
    actorUserId: string,
    settlementId: string,
    financialAccountId: string | null,
  ): Promise<SettlementDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const existing = await this.settlementRepository.findByIdForPartyForUpdate(settlementId, actorUserId);
      if (!existing) {
        throw new NotFoundError('Acerto de contas não encontrado.', 'SETTLEMENT_NOT_FOUND');
      }

      if (financialAccountId !== null) {
        const account = await this.accountPort.assertOwned(financialAccountId, actorUserId);
        assertDomainSameCurrency(
          existing.currencyCode,
          account.currencyCode,
          'A conta vinculada ao acerto deve possuir a mesma moeda do acerto.',
        );
      }

      const updated = await this.settlementRepository.updatePartyFinancialAccount(
        existing.id,
        existing.isPayer(actorUserId),
        financialAccountId,
      );

      const [projected] = await this.balanceService.projectSettlements(actorUserId, [updated]);
      return projected!;
    });
  }
}
