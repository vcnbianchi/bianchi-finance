import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { UnauthorizedError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../domain/events/authEvents.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';

export interface DeleteAccountInput {
  actorUserId: string;
  password: string;
}

export class DeleteAccountUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: DeleteAccountInput): Promise<void> {
    const existing = await this.userRepository.findById(input.actorUserId);
    if (!existing) {
      throw new UnauthorizedError('Sessão inválida ou expirada.', 'INVALID_SESSION');
    }

    const passwordValid = await this.passwordHasher.verify(existing.passwordHash, input.password);
    if (!passwordValid) {
      throw new UnauthorizedError(
        'Senha incorreta. Confirme sua senha atual para excluir a conta.',
        'INVALID_PASSWORD',
      );
    }

    await this.unitOfWork.runInTransaction(async () => {
      const lockedUser = await this.userRepository.findByIdForUpdate(input.actorUserId);
      if (!lockedUser) {
        throw new UnauthorizedError('Sessão inválida ou expirada.', 'INVALID_SESSION');
      }

      // Immediately revoke all active sessions to prevent concurrent mutations.
      await this.sessionRepository.deleteAllByUserId(lockedUser.id);

      // Notify all owning modules (sharing, documents, ledger, audit) inside the same ACID transaction
      // under an explicit system RLS scope for LGPD cross-participant anonymization & orphan cleanup.
      const event: AccountDeletionRequestedEvent = {
        name: ACCOUNT_DELETION_REQUESTED_EVENT,
        occurredAt: this.clock.now(),
        payload: {
          userId: lockedUser.id,
          userName: lockedUser.name,
          emailNormalized: lockedUser.email.toString(),
        },
      };
      await this.unitOfWork.runAsSystem(() => this.eventBus.publish(event));

      await this.userRepository.deleteById(lockedUser.id);
    });
  }
}
