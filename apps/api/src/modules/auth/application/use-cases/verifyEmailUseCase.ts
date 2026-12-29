import type { AuthMessageResponse } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { PUBLIC_DOMAIN_ERROR_CODES, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { EMAIL_VERIFIED_EVENT, type EmailVerifiedEvent } from '../../domain/events/authEvents.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';

export interface VerifyEmailInput {
  token: string;
}

const INVALID_VERIFICATION_TOKEN_MESSAGE = 'Link de verificação inválido ou expirado.';

export class VerifyEmailUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly authActionTokenRepository: AuthActionTokenRepository,
    private readonly tokenService: TokenServicePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: VerifyEmailInput): Promise<AuthMessageResponse> {
    const rawToken = input.token.trim();
    if (!rawToken) {
      throw new ValidationError(INVALID_VERIFICATION_TOKEN_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN);
    }

    const now = this.clock.now();
    const tokenHash = this.tokenService.sha256Hex(rawToken);
    const tokenRecord = await this.authActionTokenRepository.findByTokenHash(tokenHash);

    if (!tokenRecord || tokenRecord.purpose !== 'email_verification' || !tokenRecord.isUsable(now)) {
      throw new ValidationError(INVALID_VERIFICATION_TOKEN_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN);
    }

    await this.unitOfWork.runInTransaction(async () => {
      const consumed = await this.authActionTokenRepository.consumeIfUnused(tokenRecord.id, now);
      if (!consumed) {
        throw new ValidationError(
          INVALID_VERIFICATION_TOKEN_MESSAGE,
          PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
        );
      }

      const user = await this.userRepository.findByIdForUpdate(tokenRecord.userId);
      if (!user) {
        throw new ValidationError(
          INVALID_VERIFICATION_TOKEN_MESSAGE,
          PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
        );
      }

      if (!user.isEmailVerified()) {
        await this.userRepository.markEmailVerified(user.id, now);
      }

      await this.authActionTokenRepository.invalidateActiveByUserAndPurpose(user.id, 'email_verification', now);

      const event: EmailVerifiedEvent = {
        name: EMAIL_VERIFIED_EVENT,
        occurredAt: now,
        payload: {
          userId: user.id,
          emailNormalized: user.email.toString(),
        },
      };
      await this.eventBus.publish(event);
    });

    return {
      message: 'E-mail confirmado com sucesso. Você já pode entrar na sua conta.',
    };
  }
}
