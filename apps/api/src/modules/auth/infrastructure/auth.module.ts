import { Global, Module, type DynamicModule } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { EmailSenderPort } from '../application/ports/emailSenderPort.js';
import type { PasswordHasherPort } from '../application/ports/passwordHasherPort.js';
import type { TokenServicePort } from '../application/ports/tokenServicePort.js';
import { UserDirectoryService } from '../application/services/userDirectoryService.js';
import { AdminResetPasswordUseCase } from '../application/use-cases/adminResetPasswordUseCase.js';
import { AuthenticateSessionUseCase } from '../application/use-cases/authenticateSessionUseCase.js';
import { BootstrapUserUseCase } from '../application/use-cases/bootstrapUserUseCase.js';
import { CleanupExpiredAuthDataUseCase } from '../application/use-cases/cleanupExpiredAuthDataUseCase.js';
import { DeleteAccountUseCase } from '../application/use-cases/deleteAccountUseCase.js';
import { LoginUserUseCase } from '../application/use-cases/loginUserUseCase.js';
import { LogoutUserUseCase } from '../application/use-cases/logoutUserUseCase.js';
import { RegisterUserUseCase } from '../application/use-cases/registerUserUseCase.js';
import { RequestPasswordResetUseCase } from '../application/use-cases/requestPasswordResetUseCase.js';
import { ResendVerificationEmailUseCase } from '../application/use-cases/resendVerificationEmailUseCase.js';
import { ResetPasswordUseCase } from '../application/use-cases/resetPasswordUseCase.js';
import { UpdateProfilePreferencesUseCase } from '../application/use-cases/updateProfilePreferencesUseCase.js';
import { VerifyEmailUseCase } from '../application/use-cases/verifyEmailUseCase.js';
import type { AuthActionTokenRepository } from '../domain/repositories/authActionTokenRepository.js';
import type { SessionRepository } from '../domain/repositories/sessionRepository.js';
import type { UserRepository } from '../domain/repositories/userRepository.js';
import { AuthController } from '../presentation/controllers/auth.controller.js';
import { AuthGuard } from '../presentation/guards/authGuard.js';
import { AuthRateLimitGuard } from '../presentation/guards/authRateLimitGuard.js';
import { CsrfGuard } from '../presentation/guards/csrfGuard.js';
import { Argon2PasswordHasher } from './adapters/argon2PasswordHasher.js';
import { CryptoTokenService } from './adapters/cryptoTokenService.js';
import { NoopEmailSender } from './adapters/noopEmailSender.js';
import {
  AUTH_ACTION_TOKEN_REPOSITORY,
  AUTH_CONFIG,
  type AuthModuleConfig,
  EMAIL_SENDER_PORT,
  PASSWORD_HASHER_PORT,
  SESSION_REPOSITORY,
  TOKEN_SERVICE_PORT,
  USER_DIRECTORY_PORT,
  USER_REPOSITORY,
} from './authTokens.js';
import { DrizzleAuthActionTokenRepository } from './repositories/drizzleAuthActionTokenRepository.js';
import { DrizzleSessionRepository } from './repositories/drizzleSessionRepository.js';
import { DrizzleUserRepository } from './repositories/drizzleUserRepository.js';

@Global()
@Module({})
export class AuthModule {
  public static forRoot(config: AuthModuleConfig): DynamicModule {
    const emailSender = config.emailSender ?? new NoopEmailSender();

    return {
      module: AuthModule,
      controllers: [AuthController],
      providers: [
        { provide: AUTH_CONFIG, useValue: config },
        { provide: PASSWORD_HASHER_PORT, useClass: Argon2PasswordHasher },
        { provide: TOKEN_SERVICE_PORT, useClass: CryptoTokenService },
        { provide: EMAIL_SENDER_PORT, useValue: emailSender },
        {
          provide: USER_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleUserRepository(uow),
        },
        {
          provide: SESSION_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleSessionRepository(uow),
        },
        {
          provide: AUTH_ACTION_TOKEN_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleAuthActionTokenRepository(uow),
        },
        {
          provide: RegisterUserUseCase,
          inject: [
            USER_REPOSITORY,
            AUTH_ACTION_TOKEN_REPOSITORY,
            PASSWORD_HASHER_PORT,
            TOKEN_SERVICE_PORT,
            EMAIL_SENDER_PORT,
            UNIT_OF_WORK,
            DOMAIN_EVENT_BUS,
            CLOCK,
            AUTH_CONFIG,
          ],
          useFactory: (
            userRepo: UserRepository,
            tokenRepo: AuthActionTokenRepository,
            hasher: PasswordHasherPort,
            tokenService: TokenServicePort,
            sender: EmailSenderPort,
            uow: UnitOfWork,
            eventBus: DomainEventBus,
            clock: Clock,
            authConfig: AuthModuleConfig,
          ) =>
            new RegisterUserUseCase(userRepo, tokenRepo, hasher, tokenService, sender, uow, eventBus, clock, {
              registrationEnabled: authConfig.registrationEnabled,
              appPublicUrl: authConfig.appPublicUrl,
            }),
        },
        {
          provide: VerifyEmailUseCase,
          inject: [
            USER_REPOSITORY,
            AUTH_ACTION_TOKEN_REPOSITORY,
            TOKEN_SERVICE_PORT,
            UNIT_OF_WORK,
            DOMAIN_EVENT_BUS,
            CLOCK,
          ],
          useFactory: (
            userRepo: UserRepository,
            tokenRepo: AuthActionTokenRepository,
            tokenService: TokenServicePort,
            uow: UnitOfWork,
            eventBus: DomainEventBus,
            clock: Clock,
          ) => new VerifyEmailUseCase(userRepo, tokenRepo, tokenService, uow, eventBus, clock),
        },
        {
          provide: ResendVerificationEmailUseCase,
          inject: [
            USER_REPOSITORY,
            AUTH_ACTION_TOKEN_REPOSITORY,
            TOKEN_SERVICE_PORT,
            EMAIL_SENDER_PORT,
            UNIT_OF_WORK,
            CLOCK,
            AUTH_CONFIG,
          ],
          useFactory: (
            userRepo: UserRepository,
            tokenRepo: AuthActionTokenRepository,
            tokenService: TokenServicePort,
            sender: EmailSenderPort,
            uow: UnitOfWork,
            clock: Clock,
            authConfig: AuthModuleConfig,
          ) =>
            new ResendVerificationEmailUseCase(
              userRepo,
              tokenRepo,
              tokenService,
              sender,
              uow,
              clock,
              authConfig.appPublicUrl,
            ),
        },
        {
          provide: RequestPasswordResetUseCase,
          inject: [
            USER_REPOSITORY,
            AUTH_ACTION_TOKEN_REPOSITORY,
            TOKEN_SERVICE_PORT,
            EMAIL_SENDER_PORT,
            UNIT_OF_WORK,
            CLOCK,
            AUTH_CONFIG,
          ],
          useFactory: (
            userRepo: UserRepository,
            tokenRepo: AuthActionTokenRepository,
            tokenService: TokenServicePort,
            sender: EmailSenderPort,
            uow: UnitOfWork,
            clock: Clock,
            authConfig: AuthModuleConfig,
          ) =>
            new RequestPasswordResetUseCase(
              userRepo,
              tokenRepo,
              tokenService,
              sender,
              uow,
              clock,
              authConfig.appPublicUrl,
            ),
        },
        {
          provide: ResetPasswordUseCase,
          inject: [
            USER_REPOSITORY,
            SESSION_REPOSITORY,
            AUTH_ACTION_TOKEN_REPOSITORY,
            PASSWORD_HASHER_PORT,
            TOKEN_SERVICE_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            userRepo: UserRepository,
            sessionRepo: SessionRepository,
            tokenRepo: AuthActionTokenRepository,
            hasher: PasswordHasherPort,
            tokenService: TokenServicePort,
            uow: UnitOfWork,
            clock: Clock,
          ) => new ResetPasswordUseCase(userRepo, sessionRepo, tokenRepo, hasher, tokenService, uow, clock),
        },
        {
          provide: LoginUserUseCase,
          inject: [USER_REPOSITORY, SESSION_REPOSITORY, PASSWORD_HASHER_PORT, TOKEN_SERVICE_PORT, CLOCK],
          useFactory: (
            userRepo: UserRepository,
            sessionRepo: SessionRepository,
            hasher: PasswordHasherPort,
            tokenService: TokenServicePort,
            clock: Clock,
          ) => new LoginUserUseCase(userRepo, sessionRepo, hasher, tokenService, clock),
        },
        {
          provide: LogoutUserUseCase,
          inject: [SESSION_REPOSITORY],
          useFactory: (sessionRepo: SessionRepository) => new LogoutUserUseCase(sessionRepo),
        },
        {
          provide: AuthenticateSessionUseCase,
          inject: [SESSION_REPOSITORY, USER_REPOSITORY, TOKEN_SERVICE_PORT, CLOCK],
          useFactory: (
            sessionRepo: SessionRepository,
            userRepo: UserRepository,
            tokenService: TokenServicePort,
            clock: Clock,
          ) => new AuthenticateSessionUseCase(sessionRepo, userRepo, tokenService, clock),
        },
        {
          provide: DeleteAccountUseCase,
          inject: [USER_REPOSITORY, SESSION_REPOSITORY, PASSWORD_HASHER_PORT, UNIT_OF_WORK, DOMAIN_EVENT_BUS, CLOCK],
          useFactory: (
            userRepo: UserRepository,
            sessionRepo: SessionRepository,
            hasher: PasswordHasherPort,
            uow: UnitOfWork,
            eventBus: DomainEventBus,
            clock: Clock,
          ) => new DeleteAccountUseCase(userRepo, sessionRepo, hasher, uow, eventBus, clock),
        },
        {
          provide: UpdateProfilePreferencesUseCase,
          inject: [USER_REPOSITORY, CLOCK],
          useFactory: (userRepo: UserRepository, clock: Clock) => new UpdateProfilePreferencesUseCase(userRepo, clock),
        },
        {
          provide: CleanupExpiredAuthDataUseCase,
          inject: [SESSION_REPOSITORY, AUTH_ACTION_TOKEN_REPOSITORY, CLOCK],
          useFactory: (sessionRepo: SessionRepository, tokenRepo: AuthActionTokenRepository, clock: Clock) =>
            new CleanupExpiredAuthDataUseCase(sessionRepo, tokenRepo, clock),
        },
        {
          provide: BootstrapUserUseCase,
          inject: [USER_REPOSITORY, PASSWORD_HASHER_PORT, UNIT_OF_WORK, DOMAIN_EVENT_BUS, CLOCK],
          useFactory: (
            userRepo: UserRepository,
            hasher: PasswordHasherPort,
            uow: UnitOfWork,
            eventBus: DomainEventBus,
            clock: Clock,
          ) => new BootstrapUserUseCase(userRepo, hasher, uow, eventBus, clock),
        },
        {
          provide: AdminResetPasswordUseCase,
          inject: [
            USER_REPOSITORY,
            SESSION_REPOSITORY,
            AUTH_ACTION_TOKEN_REPOSITORY,
            PASSWORD_HASHER_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            userRepo: UserRepository,
            sessionRepo: SessionRepository,
            tokenRepo: AuthActionTokenRepository,
            hasher: PasswordHasherPort,
            uow: UnitOfWork,
            clock: Clock,
          ) => new AdminResetPasswordUseCase(userRepo, sessionRepo, tokenRepo, hasher, uow, clock),
        },
        {
          provide: UserDirectoryService,
          inject: [USER_REPOSITORY],
          useFactory: (userRepo: UserRepository) => new UserDirectoryService(userRepo),
        },
        {
          provide: USER_DIRECTORY_PORT,
          useExisting: UserDirectoryService,
        },
        AuthGuard,
        CsrfGuard,
        AuthRateLimitGuard,
      ],
      exports: [
        AUTH_CONFIG,
        TOKEN_SERVICE_PORT,
        EMAIL_SENDER_PORT,
        USER_DIRECTORY_PORT,
        AuthenticateSessionUseCase,
        CleanupExpiredAuthDataUseCase,
        BootstrapUserUseCase,
        AdminResetPasswordUseCase,
        AuthGuard,
        CsrfGuard,
      ],
    };
  }
}
