import { PASSWORD_MIN_LENGTH } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';

export interface AdminResetPasswordInput {
  email: string;
  newPassword: string;
}

export class AdminResetPasswordUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly authActionTokenRepository: AuthActionTokenRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: AdminResetPasswordInput): Promise<{ userId: string; email: string }> {
    if (input.newPassword.length < PASSWORD_MIN_LENGTH || input.newPassword.length > 128) {
      throw new ValidationError(
        `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
        'INVALID_PASSWORD_LENGTH',
      );
    }

    const emailNormalized = Email.create(input.email).toString();
    const user = await this.userRepository.findByEmail(emailNormalized);
    if (!user) {
      throw new NotFoundError('Usuário não encontrado.', 'USER_NOT_FOUND');
    }

    const now = this.clock.now();
    const passwordHash = await this.passwordHasher.hash(input.newPassword);

    await this.unitOfWork.runInTransaction(async () => {
      await this.userRepository.updatePasswordHash(user.id, passwordHash, now);
      if (!user.isEmailVerified()) {
        await this.userRepository.markEmailVerified(user.id, now);
      }
      await this.authActionTokenRepository.invalidateActiveByUserAndPurpose(user.id, 'password_reset', now);
      await this.sessionRepository.deleteAllByUserId(user.id);
    });

    return {
      userId: user.id,
      email: user.email.toString(),
    };
  }
}
