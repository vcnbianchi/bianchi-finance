import type { BankCode, FinancialAccountDto, FinancialAccountType } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import { FinancialAccount } from '../../domain/entities/financialAccount.js';
import type { FinancialAccountRepository } from '../../domain/repositories/financialAccountRepository.js';
import type { LedgerAccountBalanceService } from '../services/ledgerBalanceService.js';

function toAccountDto(account: FinancialAccount, flowDeltaCents = 0): FinancialAccountDto {
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    bankCode: account.bankCode,
    branchNumber: account.branchNumber,
    accountNumber: account.accountNumber,
    accountDigit: account.accountDigit,
    initialBalanceCents: account.initialBalanceCents,
    currentBalanceCents: account.initialBalanceCents + flowDeltaCents,
    currencyCode: account.currencyCode,
    archivedAt: account.archivedAt ? account.archivedAt.toISOString() : null,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export class ListFinancialAccountsUseCase {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly balanceService: LedgerAccountBalanceService,
  ) {}

  public async execute(ownerUserId: string): Promise<FinancialAccountDto[]> {
    const [accounts, deltas] = await Promise.all([
      this.accountRepository.findAllByOwner(ownerUserId),
      this.balanceService.getFlowDeltasByAccountId(ownerUserId),
    ]);

    return accounts.map((acc) => toAccountDto(acc, deltas.get(acc.id) ?? 0));
  }
}

export interface CreateFinancialAccountInput {
  ownerUserId: string;
  name: string;
  type: FinancialAccountType;
  bankCode: BankCode;
  branchNumber?: string | null;
  accountNumber?: string | null;
  accountDigit?: string | null;
  initialBalanceCents: number;
}

export class CreateFinancialAccountUseCase {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateFinancialAccountInput): Promise<FinancialAccountDto> {
    const account = FinancialAccount.create({
      ownerUserId: input.ownerUserId,
      name: input.name,
      type: input.type,
      bankCode: input.bankCode,
      branchNumber: input.branchNumber,
      accountNumber: input.accountNumber,
      accountDigit: input.accountDigit,
      initialBalanceCents: input.initialBalanceCents,
      now: this.clock.now(),
    });

    const created = await this.accountRepository.create(account);
    return toAccountDto(created, 0);
  }
}

export interface UpdateFinancialAccountInput {
  ownerUserId: string;
  accountId: string;
  name?: string;
  type?: FinancialAccountType;
  bankCode?: BankCode;
  branchNumber?: string | null;
  accountNumber?: string | null;
  accountDigit?: string | null;
  initialBalanceCents?: number;
}

export class UpdateFinancialAccountUseCase {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly balanceService: LedgerAccountBalanceService,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateFinancialAccountInput): Promise<FinancialAccountDto> {
    const existing = await this.accountRepository.findByIdAndOwner(
      input.accountId,
      input.ownerUserId,
    );
    if (!existing) {
      throw new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }

    const next = existing.update(input, this.clock.now());
    const saved = await this.accountRepository.save(next);
    const deltas = await this.balanceService.getFlowDeltasByAccountId(input.ownerUserId, saved.id);
    return toAccountDto(saved, deltas.get(saved.id) ?? 0);
  }
}

export class ArchiveFinancialAccountUseCase {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly balanceService: LedgerAccountBalanceService,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, accountId: string): Promise<FinancialAccountDto> {
    const existing = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }

    const saved = await this.accountRepository.save(existing.archive(this.clock.now()));
    const deltas = await this.balanceService.getFlowDeltasByAccountId(ownerUserId, saved.id);
    return toAccountDto(saved, deltas.get(saved.id) ?? 0);
  }
}

export class UnarchiveFinancialAccountUseCase {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly balanceService: LedgerAccountBalanceService,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, accountId: string): Promise<FinancialAccountDto> {
    const existing = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }

    const saved = await this.accountRepository.save(existing.unarchive(this.clock.now()));
    const deltas = await this.balanceService.getFlowDeltasByAccountId(ownerUserId, saved.id);
    return toAccountDto(saved, deltas.get(saved.id) ?? 0);
  }
}
