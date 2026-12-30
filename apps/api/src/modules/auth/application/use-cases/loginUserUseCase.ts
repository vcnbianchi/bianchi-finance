import type { Clock } from '../../../../shared/application/ports/clock.js';
import {
  ForbiddenError,
  PUBLIC_DOMAIN_ERROR_CODES,
  UnauthorizedError,
} from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { Session } from '../../domain/entities/session.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { AuthSessionResult } from '../dto/authDto.js';
import type { PasswordHasherPort } from '../ports/passwordHasherPort.js';
import type { TokenServicePort } from '../ports/tokenServicePort.js';

export interface LoginUserInput {
  email: string;
  password: string;
  previousSessionToken?: string;
}

const INVALID_CREDENTIALS_MESSAGE = 'E-mail ou senha inválidos.';

export class LoginUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly clock: Clock,
  ) {}

  public async execute(input: LoginUserInput): Promise<AuthSessionResult> {
    let normalizedEmail: string;
    try {
      normalizedEmail = Email.create(input.email).toString();
    } catch {
      await this.passwordHasher.verifyDummy(input.password);
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_CREDENTIALS);
    }

    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user) {
      await this.passwordHasher.verifyDummy(input.password);
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_CREDENTIALS);
    }

    const validPassword = await this.passwordHasher.verify(user.passwordHash, input.password);
    if (!validPassword) {
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE, PUBLIC_DOMAIN_ERROR_CODES.INVALID_CREDENTIALS);
    }

    // Check email verification ONLY after password verification to preserve anti-enumeration (T-06 / ADR-0010).
    if (!user.isEmailVerified()) {
      throw new ForbiddenError(
        'Confirme seu e-mail antes de entrar. Você pode solicitar um novo link de verificação.',
        PUBLIC_DOMAIN_ERROR_CODES.EMAIL_NOT_VERIFIED,
      );
    }

    // Rotate any previous session cookie to prevent session fixation.
    if (input.previousSessionToken) {
      await this.sessionRepository.deleteByTokenHash(this.tokenService.sha256Hex(input.previousSessionToken));
    }

    const sessionToken = this.tokenService.generateOpaqueToken();
    const csrfToken = this.tokenService.generateOpaqueToken();
    const session = await this.sessionRepository.create(
      Session.create({
        userId: user.id,
        tokenHash: this.tokenService.sha256Hex(sessionToken),
        csrfTokenHash: this.tokenService.sha256Hex(csrfToken),
        now: this.clock.now(),
      }),
    );

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email.toString(),
        timezone: user.timezone,
        defaultCurrencyCode: user.defaultCurrencyCode,
      },
      sessionId: session.id,
      sessionToken,
      csrfToken,
      expiresAt: session.expiresAt,
    };
  }
}
