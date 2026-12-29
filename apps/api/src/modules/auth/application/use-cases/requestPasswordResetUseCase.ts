import type { AuthMessageResponse } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ExternalServiceError, PUBLIC_DOMAIN_ERROR_CODES } from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { AuthActionToken } from '../../domain/entities/authActionToken.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { EmailSenderPort } from '../ports/emailSenderPort.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';
import { buildPasswordResetEmailMessage } from './authEmailTemplates.js';

export interface RequestPasswordResetInput {
  email: string;
}

export const NEUTRAL_PASSWORD_RESET_REQUEST_MESSAGE =
  'Se o e-mail informado estiver cadastrado e verificado, enviaremos instruções para redefinir sua senha.';

export class RequestPasswordResetUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly authActionTokenRepository: AuthActionTokenRepository,
    private readonly tokenService: TokenServicePort,
    private readonly emailSender: EmailSenderPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly appPublicUrl: string,
  ) {}

  public async execute(input: RequestPasswordResetInput): Promise<AuthMessageResponse> {
    if (!this.emailSender.isConfigured()) {
      throw new ExternalServiceError(
        'A recuperação de senha por e-mail não está habilitada nesta instância.',
        PUBLIC_DOMAIN_ERROR_CODES.EMAIL_DELIVERY_NOT_CONFIGURED,
        503,
      );
    }

    let normalizedEmail: string;
    try {
      normalizedEmail = Email.create(input.email).toString();
    } catch {
      return { message: NEUTRAL_PASSWORD_RESET_REQUEST_MESSAGE };
    }

    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user || !user.isEmailVerified()) {
      return { message: NEUTRAL_PASSWORD_RESET_REQUEST_MESSAGE };
    }

    const now = this.clock.now();
    const rawToken = this.tokenService.generateOpaqueToken();
    const tokenHash = this.tokenService.sha256Hex(rawToken);

    await this.unitOfWork.runInTransaction(async () => {
      await this.authActionTokenRepository.invalidateActiveByUserAndPurpose(user.id, 'password_reset', now);
      await this.authActionTokenRepository.create(
        AuthActionToken.create({
          userId: user.id,
          purpose: 'password_reset',
          tokenHash,
          now,
        }),
      );
    });

    await this.emailSender.send(
      buildPasswordResetEmailMessage({
        to: user.email.toString(),
        recipientName: user.name,
        appPublicUrl: this.appPublicUrl,
        rawToken,
      }),
    );

    return { message: NEUTRAL_PASSWORD_RESET_REQUEST_MESSAGE };
  }
}
