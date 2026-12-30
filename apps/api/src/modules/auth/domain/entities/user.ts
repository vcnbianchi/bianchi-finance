import { API_ERROR_CODES, DEFAULT_CURRENCY_CODE, DEFAULT_TIMEZONE, isValidIanaTimeZone } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface UserProps {
  id?: string;
  name: string;
  email: Email;
  passwordHash: string;
  emailVerifiedAt?: Date | null;
  timezone?: string;
  defaultCurrencyCode?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class User {
  public readonly id: string;
  public readonly name: string;
  public readonly email: Email;
  public readonly passwordHash: string;
  public readonly emailVerifiedAt: Date | null;
  public readonly timezone: string;
  public readonly defaultCurrencyCode: string;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: Required<UserProps>) {
    this.id = props.id;
    this.name = props.name;
    this.email = props.email;
    this.passwordHash = props.passwordHash;
    this.emailVerifiedAt = props.emailVerifiedAt;
    this.timezone = props.timezone;
    this.defaultCurrencyCode = props.defaultCurrencyCode;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static validateTimeZone(raw: string): string {
    const trimmed = raw.trim();
    if (!isValidIanaTimeZone(trimmed)) {
      throw new ValidationError(
        'Fuso horário IANA inválido. Exemplo válido: America/Sao_Paulo.',
        API_ERROR_CODES.INVALID_TIMEZONE,
      );
    }
    return trimmed;
  }

  public static create(input: {
    name: string;
    email: Email;
    passwordHash: string;
    emailVerifiedAt?: Date | null;
    timezone?: string;
    defaultCurrencyCode?: string;
    now: Date;
  }): User {
    const trimmedName = input.name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      throw new ValidationError('Informe um nome com pelo menos 2 caracteres.', 'INVALID_USER_NAME');
    }
    if (!input.passwordHash.startsWith('$argon2id$')) {
      throw new ValidationError('Hash de senha inválido.', 'INVALID_PASSWORD_HASH');
    }

    const timezone = User.validateTimeZone(input.timezone ?? DEFAULT_TIMEZONE);
    const defaultCurrencyCode = validateDomainCurrencyCode(input.defaultCurrencyCode ?? DEFAULT_CURRENCY_CODE);

    return new User({
      id: '',
      name: trimmedName,
      email: input.email,
      passwordHash: input.passwordHash,
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      timezone,
      defaultCurrencyCode,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: Required<UserProps>): User {
    return new User(props);
  }

  public isEmailVerified(): boolean {
    return this.emailVerifiedAt !== null;
  }
}
