import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export const AUTH_ACTION_TOKEN_PURPOSES = ['email_verification', 'password_reset'] as const;
export type AuthActionTokenPurpose = (typeof AUTH_ACTION_TOKEN_PURPOSES)[number];

export const EMAIL_VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface AuthActionTokenProps {
  id?: string;
  userId: string;
  purpose: AuthActionTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export class AuthActionToken {
  public readonly id: string;
  public readonly userId: string;
  public readonly purpose: AuthActionTokenPurpose;
  public readonly tokenHash: string;
  public readonly expiresAt: Date;
  public readonly consumedAt: Date | null;
  public readonly createdAt: Date;

  private constructor(props: Required<AuthActionTokenProps>) {
    this.id = props.id;
    this.userId = props.userId;
    this.purpose = props.purpose;
    this.tokenHash = props.tokenHash;
    this.expiresAt = props.expiresAt;
    this.consumedAt = props.consumedAt;
    this.createdAt = props.createdAt;
  }

  public static create(input: {
    userId: string;
    purpose: AuthActionTokenPurpose;
    tokenHash: string;
    now: Date;
  }): AuthActionToken {
    if (input.tokenHash.length !== 64) {
      throw new ValidationError('Hash de token de ação inválido.', 'INVALID_ACTION_TOKEN_HASH');
    }

    const ttlMs =
      input.purpose === 'email_verification' ? EMAIL_VERIFICATION_TOKEN_TTL_MS : PASSWORD_RESET_TOKEN_TTL_MS;

    return new AuthActionToken({
      id: '',
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: input.tokenHash,
      expiresAt: new Date(input.now.getTime() + ttlMs),
      consumedAt: null,
      createdAt: input.now,
    });
  }

  public static reconstitute(props: Required<AuthActionTokenProps>): AuthActionToken {
    return new AuthActionToken(props);
  }

  public isExpired(now: Date): boolean {
    return this.expiresAt.getTime() <= now.getTime();
  }

  public isConsumed(): boolean {
    return this.consumedAt !== null;
  }

  public isUsable(now: Date): boolean {
    return !this.isConsumed() && !this.isExpired(now);
  }
}
