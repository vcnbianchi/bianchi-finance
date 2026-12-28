import { ValidationError } from '../errors/domainError.js';

const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class Email {
  private readonly normalized: string;

  private constructor(normalized: string) {
    this.normalized = normalized;
  }

  public static create(raw: string): Email {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || normalized.length > 254 || !SIMPLE_EMAIL_PATTERN.test(normalized)) {
      throw new ValidationError('Endereço de e-mail inválido.', 'INVALID_EMAIL');
    }
    return new Email(normalized);
  }

  public static reconstitute(normalized: string): Email {
    return new Email(normalized);
  }

  public toString(): string {
    return this.normalized;
  }

  public equals(other: Email): boolean {
    return this.normalized === other.normalized;
  }
}
