import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { ActiveSessionContext } from '../dto/authDto.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';

export interface AuthenticateSessionInput {
  rawSessionToken: string;
}

export class AuthenticateSessionUseCase {
  constructor(
    private readonly sessionRepository: SessionRepository,
    private readonly userRepository: UserRepository,
    private readonly tokenService: TokenServicePort,
    private readonly clock: Clock,
  ) {}

  public async execute(input: AuthenticateSessionInput): Promise<ActiveSessionContext | null> {
    const now = this.clock.now();
    const tokenHash = this.tokenService.sha256Hex(input.rawSessionToken);

    const session = await this.sessionRepository.findByTokenHash(tokenHash);
    if (!session) {
      return null;
    }

    if (session.isExpired(now) || session.isIdleExpired(now)) {
      await this.sessionRepository.deleteById(session.id);
      return null;
    }

    const user = await this.userRepository.findById(session.userId);
    if (!user) {
      await this.sessionRepository.deleteById(session.id);
      return null;
    }

    // Throttle last_seen_at writes to avoid an UPDATE on every authenticated request (ADR-0010).
    if (session.shouldTouchLastSeen(now)) {
      await this.sessionRepository.touchLastSeen(session.id, now);
    }

    return {
      sessionId: session.id,
      csrfTokenHash: session.csrfTokenHash,
      user: {
        id: user.id,
        name: user.name,
        email: user.email.toString(),
        timezone: user.timezone,
        defaultCurrencyCode: user.defaultCurrencyCode,
      },
    };
  }
}
