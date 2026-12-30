import {
  API_ERROR_CODES,
  MAX_MONEY_CENTS,
  MIN_MONEY_CENTS,
  safeAddCents,
  safeSubtractCents,
  toCurrencyCode,
  toMoneyCents,
  type CurrencyCode,
  type MoneyCents as BrandedMoneyCents,
} from '@bianchi-finance/shared';
import { ValidationError } from '../errors/domainError.js';

export class MoneyCents {
  private readonly cents: BrandedMoneyCents;

  private constructor(cents: BrandedMoneyCents) {
    this.cents = cents;
  }

  public static fromCents(value: number): MoneyCents {
    if (!Number.isSafeInteger(value)) {
      throw new ValidationError(
        'Valor monetário deve ser um inteiro seguro válido em centavos.',
        API_ERROR_CODES.INVALID_MONEY_CENTS,
      );
    }
    if (value < MIN_MONEY_CENTS || value > MAX_MONEY_CENTS) {
      throw new ValidationError(
        'Valor monetário excede o limite suportado pelo domínio.',
        API_ERROR_CODES.MONEY_OVERFLOW,
      );
    }
    return new MoneyCents(toMoneyCents(value));
  }

  public static zero(): MoneyCents {
    return new MoneyCents(toMoneyCents(0));
  }

  public static positive(value: number, fieldLabel = 'Valor'): MoneyCents {
    const money = MoneyCents.fromCents(value);
    if (money.cents <= 0) {
      throw new ValidationError(`${fieldLabel} deve ser maior que zero.`, 'NON_POSITIVE_MONEY_CENTS');
    }
    return money;
  }

  public static nonNegative(value: number, fieldLabel = 'Valor'): MoneyCents {
    const money = MoneyCents.fromCents(value);
    if (money.cents < 0) {
      throw new ValidationError(`${fieldLabel} não pode ser negativo.`, 'NEGATIVE_MONEY_CENTS');
    }
    return money;
  }

  public toBranded(): BrandedMoneyCents {
    return this.cents;
  }

  public toNumber(): number {
    return this.cents;
  }

  public add(other: MoneyCents): MoneyCents {
    try {
      return MoneyCents.fromCents(safeAddCents(this.cents, other.cents));
    } catch {
      throw new ValidationError('Soma monetária excede o limite suportado.', API_ERROR_CODES.MONEY_OVERFLOW);
    }
  }

  public subtract(other: MoneyCents): MoneyCents {
    try {
      return MoneyCents.fromCents(safeSubtractCents(this.cents, other.cents));
    } catch {
      throw new ValidationError('Subtração monetária excede o limite suportado.', API_ERROR_CODES.MONEY_OVERFLOW);
    }
  }

  public isZero(): boolean {
    return this.cents === 0;
  }

  public isPositive(): boolean {
    return this.cents > 0;
  }

  public isNegative(): boolean {
    return this.cents < 0;
  }

  public equals(other: MoneyCents): boolean {
    return this.cents === other.cents;
  }
}

export function validateDomainCurrencyCode(raw: string): CurrencyCode {
  try {
    return toCurrencyCode(raw);
  } catch {
    throw new ValidationError(
      'Código de moeda inválido. Utilize o padrão ISO 4217 (3 letras maiúsculas, ex.: BRL, USD, EUR).',
      'INVALID_CURRENCY_CODE',
    );
  }
}

export function assertDomainSameCurrency(
  leftCurrency: string,
  rightCurrency: string,
  contextMessage?: string,
): CurrencyCode {
  const left = validateDomainCurrencyCode(leftCurrency);
  const right = validateDomainCurrencyCode(rightCurrency);
  if (left !== right) {
    throw new ValidationError(
      contextMessage ?? `Não é possível combinar valores de moedas diferentes (${left} e ${right}).`,
      API_ERROR_CODES.CURRENCY_MISMATCH,
    );
  }
  return left;
}
