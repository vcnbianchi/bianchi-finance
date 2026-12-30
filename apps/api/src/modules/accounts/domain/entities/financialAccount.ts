import { DEFAULT_CURRENCY_CODE, safeAddCents, type BankCode, type FinancialAccountType } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface FinancialAccountProps {
  id: string;
  ownerUserId: string;
  name: string;
  type: FinancialAccountType;
  bankCode: BankCode;
  branchNumber: string | null;
  accountNumber: string | null;
  accountDigit: string | null;
  initialBalanceCents: number;
  currencyCode: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class FinancialAccount extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly name: string;
  public readonly type: FinancialAccountType;
  public readonly bankCode: BankCode;
  public readonly branchNumber: string | null;
  public readonly accountNumber: string | null;
  public readonly accountDigit: string | null;
  public readonly initialBalanceCents: number;
  public readonly currencyCode: string;
  public readonly archivedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: FinancialAccountProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.name = props.name;
    this.type = props.type;
    this.bankCode = props.bankCode;
    this.branchNumber = props.branchNumber;
    this.accountNumber = props.accountNumber;
    this.accountDigit = props.accountDigit;
    this.initialBalanceCents = props.initialBalanceCents;
    this.currencyCode = props.currencyCode;
    this.archivedAt = props.archivedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    ownerUserId: string;
    name: string;
    type: FinancialAccountType;
    bankCode: BankCode;
    branchNumber?: string | null;
    accountNumber?: string | null;
    accountDigit?: string | null;
    initialBalanceCents: number;
    currencyCode?: string;
    now: Date;
  }): FinancialAccount {
    const trimmedName = input.name.trim();
    if (!trimmedName || trimmedName.length > 100) {
      throw new ValidationError('Informe o nome da conta.', 'INVALID_ACCOUNT_NAME');
    }
    const initialBalance = MoneyCents.fromCents(input.initialBalanceCents);
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);

    return new FinancialAccount({
      id: '',
      ownerUserId: input.ownerUserId,
      name: trimmedName,
      type: input.type,
      bankCode: input.bankCode,
      branchNumber: input.branchNumber ?? null,
      accountNumber: input.accountNumber ?? null,
      accountDigit: input.accountDigit ?? null,
      initialBalanceCents: initialBalance.toNumber(),
      currencyCode,
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: FinancialAccountProps): FinancialAccount {
    return new FinancialAccount(props);
  }

  public update(
    patch: {
      name?: string;
      type?: FinancialAccountType;
      bankCode?: BankCode;
      branchNumber?: string | null;
      accountNumber?: string | null;
      accountDigit?: string | null;
      initialBalanceCents?: number;
    },
    now: Date,
  ): FinancialAccount {
    const nextName = patch.name !== undefined ? patch.name.trim() : this.name;
    if (!nextName || nextName.length > 100) {
      throw new ValidationError('Informe o nome da conta.', 'INVALID_ACCOUNT_NAME');
    }
    const nextInitial =
      patch.initialBalanceCents !== undefined
        ? MoneyCents.fromCents(patch.initialBalanceCents).toNumber()
        : this.initialBalanceCents;

    return new FinancialAccount({
      ...this,
      name: nextName,
      type: patch.type ?? this.type,
      bankCode: patch.bankCode ?? this.bankCode,
      branchNumber: patch.branchNumber !== undefined ? patch.branchNumber : this.branchNumber,
      accountNumber: patch.accountNumber !== undefined ? patch.accountNumber : this.accountNumber,
      accountDigit: patch.accountDigit !== undefined ? patch.accountDigit : this.accountDigit,
      initialBalanceCents: nextInitial,
      updatedAt: now,
    });
  }

  public archive(now: Date): FinancialAccount {
    return new FinancialAccount({ ...this, archivedAt: now, updatedAt: now });
  }

  public unarchive(now: Date): FinancialAccount {
    return new FinancialAccount({ ...this, archivedAt: null, updatedAt: now });
  }

  public currentBalanceCents(flowDeltaCents: number): number {
    return safeAddCents(this.initialBalanceCents, flowDeltaCents);
  }
}
