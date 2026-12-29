import type { Clock } from '../../../../shared/application/ports/clock.js';
import { SESSION_IDLE_TIMEOUT_MS } from '../../domain/entities/session.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';

export interface CleanupExpiredAuthDataResult {
  deletedSessions: number;
  deletedTokens: number;
}

export class CleanupExpiredAuthDataUseCase {
  constructor(
    private readonly sessionRepository: SessionRepository,
    private readonly authActionTokenRepository: AuthActionTokenRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(): Promise<CleanupExpiredAuthDataResult> {
    const now = this.clock.now();
    const idleCutoff = new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS);

    const [deletedSessions, deletedTokens] = await Promise.all([
      this.sessionRepository.deleteExpired(now, idleCutoff),
      this.authActionTokenRepository.deleteExpiredOrConsumedBefore(now),
    ]);

    return {
      deletedSessions,
      deletedTokens,
    };
  }
}
