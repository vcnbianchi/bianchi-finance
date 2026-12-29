import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days absolute
export const SESSION_IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24 hours inactivity
export const SESSION_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes write throttle

export interface SessionProps {
  id?: string;
  userId: string;
  tokenHash: string;
  csrfTokenHash: string;
  expiresAt: Date;
  lastSeenAt: Date;
  createdAt: Date;
}

export class Session {
  public readonly id: string;
  public readonly userId: string;
  public readonly tokenHash: string;
  public readonly csrfTokenHash: string;
  public readonly expiresAt: Date;
  public readonly lastSeenAt: Date;
  public readonly createdAt: Date;

  private constructor(props: Required<SessionProps>) {
    this.id = props.id;
    this.userId = props.userId;
    this.tokenHash = props.tokenHash;
    this.csrfTokenHash = props.csrfTokenHash;
    this.expiresAt = props.expiresAt;
    this.lastSeenAt = props.lastSeenAt;
    this.createdAt = props.createdAt;
  }

  public static create(input: { userId: string; tokenHash: string; csrfTokenHash: string; now: Date }): Session {
    if (input.tokenHash.length !== 64 || input.csrfTokenHash.length !== 64) {
      throw new ValidationError('Hash de token de sessão inválido.', 'INVALID_SESSION_TOKEN_HASH');
    }

    const expiresAt = new Date(input.now.getTime() + SESSION_TTL_MS);
    return new Session({
      id: '',
      userId: input.userId,
      tokenHash: input.tokenHash,
      csrfTokenHash: input.csrfTokenHash,
      expiresAt,
      lastSeenAt: input.now,
      createdAt: input.now,
    });
  }

  public static reconstitute(props: Required<SessionProps>): Session {
    return new Session(props);
  }

  public isExpired(now: Date): boolean {
    return this.expiresAt.getTime() <= now.getTime();
  }

  public isIdleExpired(now: Date): boolean {
    return now.getTime() - this.lastSeenAt.getTime() > SESSION_IDLE_TIMEOUT_MS;
  }

  public shouldTouchLastSeen(now: Date): boolean {
    return now.getTime() - this.lastSeenAt.getTime() >= SESSION_LAST_SEEN_THROTTLE_MS;
  }
}
