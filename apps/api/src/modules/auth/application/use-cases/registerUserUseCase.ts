import { PASSWORD_MIN_LENGTH, type RegisterAccountResponse } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import {
  ConflictError,
  ExternalServiceError,
  ForbiddenError,
  PUBLIC_DOMAIN_ERROR_CODES,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { AuthActionToken } from '../../domain/entities/authActionToken.js';
import { User } from '../../domain/entities/user.js';
import { USER_REGISTERED_EVENT, type UserRegisteredEvent } from '../../domain/events/authEvents.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { EmailSenderPort } from '../ports/emailSenderPort.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';
import { buildVerificationEmailMessage } from './authEmailTemplates.js';

export interface RegisterUserInput {
  name: string;
  email: string;
  password: string;
  timezone?: string;
  defaultCurrencyCode?: string;
}

export interface RegisterUserPolicy {
  registrationEnabled: boolean;
  appPublicUrl: string;
}

export const NEUTRAL_REGISTRATION_MESSAGE =
  'Cadastro recebido. Se o endereço informado for elegível, enviaremos um link de verificação por e-mail para ativar sua conta.';

export class RegisterUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly authActionTokenRepository: AuthActionTokenRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly emailSender: EmailSenderPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
    private readonly policy: RegisterUserPolicy,
  ) {}

  public async execute(input: RegisterUserInput): Promise<RegisterAccountResponse> {
    if (!this.policy.registrationEnabled) {
      throw new ForbiddenError(
        'O cadastro de novas contas está desabilitado nesta instância.',
        PUBLIC_DOMAIN_ERROR_CODES.REGISTRATION_CLOSED,
      );
    }

    if (!this.emailSender.isConfigured()) {
      throw new ExternalServiceError(
        'O envio de e-mails não está configurado nesta instância.',
        PUBLIC_DOMAIN_ERROR_CODES.EMAIL_DELIVERY_NOT_CONFIGURED,
        503,
      );
    }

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
      emailVerifiedAt: null,
      timezone: input.timezone,
      defaultCurrencyCode: input.defaultCurrencyCode,
      now,
    });

    const rawVerificationToken = this.tokenService.generateOpaqueToken();
    const tokenHash = this.tokenService.sha256Hex(rawVerificationToken);

    let createdUser: User | null = null;
    try {
      createdUser = await this.unitOfWork.runInTransaction(async () => {
        const persisted = await this.userRepository.create(candidateUser);

        await this.authActionTokenRepository.create(
          AuthActionToken.create({
            userId: persisted.id,
            purpose: 'email_verification',
            tokenHash,
            now,
          }),
        );

        const event: UserRegisteredEvent = {
          name: USER_REGISTERED_EVENT,
          occurredAt: now,
          payload: {
            userId: persisted.id,
            emailNormalized: persisted.email.toString(),
          },
        };
        await this.unitOfWork.runAsUser(persisted.id, () => this.eventBus.publish(event));

        return persisted;
      });
    } catch (error) {
      if (error instanceof ConflictError) {
        // Anti-enumeration (T-06): return identical neutral response when e-mail already exists.
        return {
          message: NEUTRAL_REGISTRATION_MESSAGE,
          requiresEmailVerification: true,
        };
      }
      throw error;
    }

    await this.emailSender.send(
      buildVerificationEmailMessage({
        to: createdUser.email.toString(),
        recipientName: createdUser.name,
        appPublicUrl: this.policy.appPublicUrl,
        rawToken: rawVerificationToken,
      }),
    );

    return {
      message: NEUTRAL_REGISTRATION_MESSAGE,
      requiresEmailVerification: true,
    };
  }
}
