import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export const FULL_PERCENTAGE_BPS = 10_000;
export const MIN_PERCENTAGE_BPS = 1;
export const MAX_PERCENTAGE_BPS = 9_999;

/**
 * Tactical DDD Value Object representing a participant share percentage in basis points
 * (1 bps = 0.01%, valid range 1..9999 so no participant holds 0% or 100% in a multi-party split).
 */
export class PercentageBps {
  private constructor(private readonly value: number) {}

  public static create(raw: number): PercentageBps {
    if (
      !Number.isInteger(raw) ||
      raw < MIN_PERCENTAGE_BPS ||
      raw > MAX_PERCENTAGE_BPS
    ) {
      throw new ValidationError(
        'Na divisão percentual, informe percentuais válidos entre 0,01% e 99,99% para todos os participantes.',
        'INVALID_PERCENTAGE_SPLIT',
      );
    }
    return new PercentageBps(raw);
  }

  public toNumber(): number {
    return this.value;
  }

  public toPercentString(): string {
    return `${(this.value / 100).toFixed(2)}%`;
  }

  public equals(other: PercentageBps): boolean {
    return this.value === other.value;
  }
}
