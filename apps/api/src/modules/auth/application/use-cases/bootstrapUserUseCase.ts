import { PASSWORD_MIN_LENGTH, type AuthUser } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { User } from '../../domain/entities/user.js';
import {
  EMAIL_VERIFIED_EVENT,
  USER_REGISTERED_EVENT,
  type EmailVerifiedEvent,
  type UserRegisteredEvent,
} from '../../domain/events/authEvents.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';

export interface BootstrapUserInput {
  name: string;
  email: string;
  password: string;
  timezone?: string;
  defaultCurrencyCode?: string;
}

export class BootstrapUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: BootstrapUserInput): Promise<AuthUser> {
    if (input.password.length < PASSWORD_MIN_LENGTH || input.password.length > 128) {
      throw new ValidationError(
        `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
        'INVALID_PASSWORD_LENGTH',
      );
    }

    const email = Email.create(input.email);
    const passwordHash = await this.passwordHasher.hash(input.password);
    const now = this.clock.now();
    const candidate = User.create({
      name: input.name,
      email,
      passwordHash,
      emailVerifiedAt: now,
      timezone: input.timezone,
      defaultCurrencyCode: input.defaultCurrencyCode,
      now,
    });

    const created = await this.unitOfWork.runInTransaction(async () => {
      const persisted = await this.userRepository.create(candidate);

      const registeredEvent: UserRegisteredEvent = {
        name: USER_REGISTERED_EVENT,
        occurredAt: now,
        payload: {
          userId: persisted.id,
          emailNormalized: persisted.email.toString(),
        },
      };
      await this.unitOfWork.runAsUser(persisted.id, () => this.eventBus.publish(registeredEvent));

      const verifiedEvent: EmailVerifiedEvent = {
        name: EMAIL_VERIFIED_EVENT,
        occurredAt: now,
        payload: {
          userId: persisted.id,
          emailNormalized: persisted.email.toString(),
        },
      };
      await this.eventBus.publish(verifiedEvent);

      return persisted;
    });

    return {
      id: created.id,
      name: created.name,
      email: created.email.toString(),
      timezone: created.timezone,
      defaultCurrencyCode: created.defaultCurrencyCode,
    };
  }
}
