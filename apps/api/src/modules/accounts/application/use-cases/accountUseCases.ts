import type {
  BankCode,
  DashboardAccountBalanceDto,
  FinancialAccountDto,
  FinancialAccountType,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import { FinancialAccount } from '../../domain/entities/financialAccount.js';
import type { AccountRepository } from '../../domain/repositories/accountRepository.js';
import type { AccountBalanceFlowProvider, AccountPort, AccountSummary } from '../ports/accountPort.js';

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
    currentBalanceCents: account.currentBalanceCents(flowDeltaCents),
    currencyCode: account.currencyCode,
    archivedAt: account.archivedAt ? account.archivedAt.toISOString() : null,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export class AccountQueryService implements AccountPort {
  constructor(
    private readonly accountRepository: AccountRepository,
    private readonly balanceFlows: AccountBalanceFlowProvider,
  ) {}

  public async assertOwned(
    accountId: string,
    ownerUserId: string,
    message = 'Conta financeira não encontrada.',
  ): Promise<AccountSummary> {
    const account = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    if (!account) {
      throw new NotFoundError(message, 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }
    return {
      id: account.id,
      ownerUserId: account.ownerUserId,
      bankCode: account.bankCode,
      currencyCode: account.currencyCode,
    };
  }

  public async findBankCodeById(accountId: string, ownerUserId: string): Promise<BankCode | null> {
    const account = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    return account ? account.bankCode : null;
  }

  public async listActiveAccountsWithBalances(ownerUserId: string): Promise<DashboardAccountBalanceDto[]> {
    const [accounts, deltas] = await Promise.all([
      this.accountRepository.findAllByOwner(ownerUserId),
      this.balanceFlows.getAccountFlowDeltas(ownerUserId),
    ]);

    return accounts
      .filter((acc) => acc.archivedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((acc) => ({
        id: acc.id,
        name: acc.name,
        type: acc.type,
        bankCode: acc.bankCode,
        initialBalanceCents: acc.initialBalanceCents,
        currentBalanceCents: acc.currentBalanceCents(deltas.get(acc.id) ?? 0),
        currencyCode: acc.currencyCode,
      }));
  }
}

export class ListAccountsUseCase {
  constructor(
    private readonly accountRepository: AccountRepository,
    private readonly balanceFlows: AccountBalanceFlowProvider,
  ) {}

  public async execute(ownerUserId: string): Promise<FinancialAccountDto[]> {
    const [accounts, deltas] = await Promise.all([
      this.accountRepository.findAllByOwner(ownerUserId),
      this.balanceFlows.getAccountFlowDeltas(ownerUserId),
    ]);

    return accounts.map((acc) => toAccountDto(acc, deltas.get(acc.id) ?? 0));
  }
}

export interface CreateAccountInput {
  ownerUserId: string;
  name: string;
  type: FinancialAccountType;
  bankCode: BankCode;
  branchNumber?: string | null;
  accountNumber?: string | null;
  accountDigit?: string | null;
  initialBalanceCents: number;
  currencyCode?: string;
}

export class CreateAccountUseCase {
  constructor(
    private readonly accountRepository: AccountRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateAccountInput): Promise<FinancialAccountDto> {
    const account = FinancialAccount.create({
      ownerUserId: input.ownerUserId,
      name: input.name,
      type: input.type,
      bankCode: input.bankCode,
      branchNumber: input.branchNumber,
      accountNumber: input.accountNumber,
      accountDigit: input.accountDigit,
      initialBalanceCents: input.initialBalanceCents,
      currencyCode: input.currencyCode,
      now: this.clock.now(),
    });

    const created = await this.accountRepository.create(account);
    return toAccountDto(created, 0);
  }
}

export interface UpdateAccountInput {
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

export class UpdateAccountUseCase {
  constructor(
    private readonly accountRepository: AccountRepository,
    private readonly balanceFlows: AccountBalanceFlowProvider,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateAccountInput): Promise<FinancialAccountDto> {
    const existing = await this.accountRepository.findByIdAndOwner(input.accountId, input.ownerUserId);
    if (!existing) {
      throw new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }

    const saved = await this.accountRepository.save(existing.update(input, this.clock.now()));
    const deltas = await this.balanceFlows.getAccountFlowDeltas(input.ownerUserId, saved.id);
    return toAccountDto(saved, deltas.get(saved.id) ?? 0);
  }
}

export class ArchiveAccountUseCase {
  constructor(
    private readonly accountRepository: AccountRepository,
    private readonly balanceFlows: AccountBalanceFlowProvider,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, accountId: string): Promise<FinancialAccountDto> {
    const existing = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }

    const saved = await this.accountRepository.save(existing.archive(this.clock.now()));
    const deltas = await this.balanceFlows.getAccountFlowDeltas(ownerUserId, saved.id);
    return toAccountDto(saved, deltas.get(saved.id) ?? 0);
  }
}

export class UnarchiveAccountUseCase {
  constructor(
    private readonly accountRepository: AccountRepository,
    private readonly balanceFlows: AccountBalanceFlowProvider,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, accountId: string): Promise<FinancialAccountDto> {
    const existing = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }

    const saved = await this.accountRepository.save(existing.unarchive(this.clock.now()));
    const deltas = await this.balanceFlows.getAccountFlowDeltas(ownerUserId, saved.id);
    return toAccountDto(saved, deltas.get(saved.id) ?? 0);
  }
}

export class CleanupUserAccountsUseCase {
  constructor(private readonly accountRepository: AccountRepository) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.accountRepository.deleteAllByOwner(ownerUserId);
  }
}
