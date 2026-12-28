import { and, asc, eq } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { FinancialAccount } from '../../domain/entities/financialAccount.js';
import type { FinancialAccountRepository } from '../../domain/repositories/financialAccountRepository.js';
import { FinancialAccountMapper } from '../mappers/ledgerMappers.js';
import { financialAccounts } from '../schema.js';

export class DrizzleFinancialAccountRepository implements FinancialAccountRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findAllByOwner(ownerUserId: string): Promise<FinancialAccount[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(financialAccounts)
      .where(eq(financialAccounts.ownerUserId, ownerUserId))
      .orderBy(asc(financialAccounts.createdAt));

    return rows.map((row) => FinancialAccountMapper.toDomain(row));
  }

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<FinancialAccount | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(financialAccounts)
      .where(and(eq(financialAccounts.id, id), eq(financialAccounts.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? FinancialAccountMapper.toDomain(row) : null;
  }

  public async create(account: FinancialAccount): Promise<FinancialAccount> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(financialAccounts)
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

    return FinancialAccountMapper.toDomain(inserted!);
  }

  public async save(account: FinancialAccount): Promise<FinancialAccount> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(financialAccounts)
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
      .where(
        and(
          eq(financialAccounts.id, account.id),
          eq(financialAccounts.ownerUserId, account.ownerUserId),
        ),
      )
      .returning();

    return FinancialAccountMapper.toDomain(updated!);
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(financialAccounts).where(eq(financialAccounts.ownerUserId, ownerUserId));
  }
}
