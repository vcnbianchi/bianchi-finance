import { and, asc, eq } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { FinancialAccount } from '../../domain/entities/financialAccount.js';
import type { AccountRepository } from '../../domain/repositories/accountRepository.js';
import { AccountMapper } from '../mappers/accountMapper.js';
import { accounts } from '../schema.js';

export class DrizzleAccountRepository implements AccountRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findAllByOwner(ownerUserId: string): Promise<FinancialAccount[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(accounts)
      .where(eq(accounts.ownerUserId, ownerUserId))
      .orderBy(asc(accounts.createdAt));

    return rows.map((row) => AccountMapper.toDomain(row));
  }

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<FinancialAccount | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? AccountMapper.toDomain(row) : null;
  }

  public async create(account: FinancialAccount): Promise<FinancialAccount> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(accounts)
      .values({
        ownerUserId: account.ownerUserId,
        name: account.name,
        type: account.type,
        bankCode: account.bankCode,
        branchNumber: account.branchNumber,
        accountNumber: account.accountNumber,
        accountDigit: account.accountDigit,
        initialBalanceCents: account.initialBalanceCents,
        currencyCode: account.currencyCode,
        archivedAt: account.archivedAt,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      })
      .returning();

    return AccountMapper.toDomain(inserted!);
  }

  public async save(account: FinancialAccount): Promise<FinancialAccount> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(accounts)
      .set({
        name: account.name,
        type: account.type,
        bankCode: account.bankCode,
        branchNumber: account.branchNumber,
        accountNumber: account.accountNumber,
        accountDigit: account.accountDigit,
        initialBalanceCents: account.initialBalanceCents,
        archivedAt: account.archivedAt,
        updatedAt: account.updatedAt,
      })
      .where(and(eq(accounts.id, account.id), eq(accounts.ownerUserId, account.ownerUserId)))
      .returning();

    return AccountMapper.toDomain(updated!);
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(accounts).where(eq(accounts.ownerUserId, ownerUserId));
  }
}
