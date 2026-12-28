import { PASSWORD_MIN_LENGTH } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ConflictError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { Session } from '../../domain/entities/session.js';
import { User } from '../../domain/entities/user.js';
import { USER_REGISTERED_EVENT, type UserRegisteredEvent } from '../../domain/events/authEvents.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { AuthSessionResult } from '../dto/authDto.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';

export interface RegisterUserInput {
  name: string;
  email: string;
  password: string;
}

const NEUTRAL_REGISTRATION_ERROR = 'Não foi possível concluir o cadastro com os dados informados.';

export class RegisterUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: RegisterUserInput): Promise<AuthSessionResult> {
    if (input.password.length < PASSWORD_MIN_LENGTH || input.password.length > 128) {
      throw new ValidationError(
        `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
        'INVALID_PASSWORD_LENGTH',
      );
    }

    const email = Email.create(input.email);
    const passwordHash = await this.passwordHasher.hash(input.password);
    const now = this.clock.now();
    const candidateUser = User.create({
      name: input.name,
      email,
      passwordHash,
      now,
    });

    let createdUser: User;
    try {
      createdUser = await this.unitOfWork.runInTransaction(async () => {
        const persisted = await this.userRepository.create(candidateUser);

        const event: UserRegisteredEvent = {
          name: USER_REGISTERED_EVENT,
          occurredAt: now,
          payload: {
            userId: persisted.id,
            emailNormalized: persisted.email.toString(),
          },
        };
        await this.eventBus.publish(event);

        return persisted;
      });
    } catch (error) {
      if (error instanceof ConflictError) {
        // Neutral anti-enumeration message when e-mail already exists.
        throw new ValidationError(NEUTRAL_REGISTRATION_ERROR, 'REGISTRATION_FAILED');
      }
      throw error;
    }

    const sessionToken = this.tokenService.generateOpaqueToken();
    const csrfToken = this.tokenService.generateOpaqueToken();
    const session = await this.sessionRepository.create(
      Session.create({
        userId: createdUser.id,
        tokenHash: this.tokenService.sha256Hex(sessionToken),
        csrfTokenHash: this.tokenService.sha256Hex(csrfToken),
        now: this.clock.now(),
      }),
    );

    return {
      user: {
        id: createdUser.id,
        name: createdUser.name,
        email: createdUser.email.toString(),
      },
      sessionId: session.id,
      sessionToken,
      csrfToken,
      expiresAt: session.expiresAt,
    };
  }
}
