import { ValidationError } from '../errors/domainError.js';

export class MoneyCents {
  private readonly cents: number;

  private constructor(cents: number) {
    this.cents = cents;
  }

  public static fromCents(value: number): MoneyCents {
    if (!Number.isSafeInteger(value)) {
      throw new ValidationError('Valor monetário deve ser um inteiro válido em centavos.', 'INVALID_MONEY_CENTS');
    }
    return new MoneyCents(value);
  }

  public static zero(): MoneyCents {
    return new MoneyCents(0);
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

  public toNumber(): number {
    return this.cents;
  }

  public add(other: MoneyCents): MoneyCents {
    return MoneyCents.fromCents(this.cents + other.cents);
  }

  public subtract(other: MoneyCents): MoneyCents {
    return MoneyCents.fromCents(this.cents - other.cents);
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
