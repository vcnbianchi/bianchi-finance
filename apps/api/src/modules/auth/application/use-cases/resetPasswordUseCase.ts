import { PASSWORD_MIN_LENGTH, type AuthMessageResponse } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { PUBLIC_DOMAIN_ERROR_CODES, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

const INVALID_RESET_TOKEN_MESSAGE = 'Link de redefinição inválido ou expirado.';

export class ResetPasswordUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly authActionTokenRepository: AuthActionTokenRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: ResetPasswordInput): Promise<AuthMessageResponse> {
    if (input.newPassword.length < PASSWORD_MIN_LENGTH || input.newPassword.length > 128) {
      throw new ValidationError(
        `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
        'INVALID_PASSWORD_LENGTH',
      );
    }

    const rawToken = input.token.trim();
    if (!rawToken) {
      throw new ValidationError(INVALID_RESET_TOKEN_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN);
    }

    const now = this.clock.now();
    const tokenHash = this.tokenService.sha256Hex(rawToken);
    const tokenRecord = await this.authActionTokenRepository.findByTokenHash(tokenHash);

    if (!tokenRecord || tokenRecord.purpose !== 'password_reset' || !tokenRecord.isUsable(now)) {
      throw new ValidationError(INVALID_RESET_TOKEN_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN);
    }

    const newPasswordHash = await this.passwordHasher.hash(input.newPassword);

    await this.unitOfWork.runInTransaction(async () => {
      const consumed = await this.authActionTokenRepository.consumeIfUnused(tokenRecord.id, now);
      if (!consumed) {
        throw new ValidationError(INVALID_RESET_TOKEN_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN);
      }

      const user = await this.userRepository.findByIdForUpdate(tokenRecord.userId);
      if (!user) {
        throw new ValidationError(INVALID_RESET_TOKEN_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN);
      }

      await this.userRepository.updatePasswordHash(user.id, newPasswordHash, now);
      await this.authActionTokenRepository.invalidateActiveByUserAndPurpose(user.id, 'password_reset', now);
      // Invalidate all active sessions immediately upon password change (docs/SECURITY.md §2.1).
      await this.sessionRepository.deleteAllByUserId(user.id);
    });

    return {
      message: 'Senha redefinida com sucesso. Faça login com sua nova senha.',
    };
  }
}
