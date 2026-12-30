import { describe, expect, it } from 'vitest';
import type { Clock } from '../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../shared/application/ports/unitOfWork.js';
import {
  ForbiddenError,
  PUBLIC_DOMAIN_ERROR_CODES,
  UnauthorizedError,
  ValidationError,
} from '../../shared/domain/errors/domainError.js';
import { InProcessDomainEventBus } from '../../shared/infrastructure/events/inProcessDomainEventBus.js';
import type { PasswordHasherPort } from './application/ports/passwordHasherPort.js';
import { AdminResetPasswordUseCase } from './application/use-cases/adminResetPasswordUseCase.js';
import { AuthenticateSessionUseCase } from './application/use-cases/authenticateSessionUseCase.js';
import { BootstrapUserUseCase } from './application/use-cases/bootstrapUserUseCase.js';
import { CleanupExpiredAuthDataUseCase } from './application/use-cases/cleanupExpiredAuthDataUseCase.js';
import { DeleteAccountUseCase } from './application/use-cases/deleteAccountUseCase.js';
import { LoginUserUseCase } from './application/use-cases/loginUserUseCase.js';
import { LogoutUserUseCase } from './application/use-cases/logoutUserUseCase.js';
import { RegisterUserUseCase } from './application/use-cases/registerUserUseCase.js';
import { RequestPasswordResetUseCase } from './application/use-cases/requestPasswordResetUseCase.js';
import { ResendVerificationEmailUseCase } from './application/use-cases/resendVerificationEmailUseCase.js';
import { ResetPasswordUseCase } from './application/use-cases/resetPasswordUseCase.js';
import { VerifyEmailUseCase } from './application/use-cases/verifyEmailUseCase.js';
import { EMAIL_VERIFICATION_TOKEN_TTL_MS, PASSWORD_RESET_TOKEN_TTL_MS } from './domain/entities/authActionToken.js';
import { SESSION_IDLE_TIMEOUT_MS, SESSION_LAST_SEEN_THROTTLE_MS, SESSION_TTL_MS } from './domain/entities/session.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  EMAIL_VERIFIED_EVENT,
  USER_REGISTERED_EVENT,
  type AccountDeletionRequestedEvent,
  type EmailVerifiedEvent,
  type UserRegisteredEvent,
} from './domain/events/authEvents.js';
import { CryptoTokenService } from './infrastructure/adapters/cryptoTokenService.js';
import { InMemoryEmailSender } from './infrastructure/adapters/inMemoryEmailSender.js';
import { NoopEmailSender } from './infrastructure/adapters/noopEmailSender.js';
import { InMemoryAuthActionTokenRepository } from './infrastructure/repositories/inMemoryAuthActionTokenRepository.js';
import { InMemorySessionRepository } from './infrastructure/repositories/inMemorySessionRepository.js';
import { InMemoryUserRepository } from './infrastructure/repositories/inMemoryUserRepository.js';

class FakePasswordHasher implements PasswordHasherPort {
  public dummyVerifyCalls = 0;

  public async hash(password: string): Promise<string> {
    return `$argon2id$fake$${password}`;
  }

  public async verify(hash: string, password: string): Promise<boolean> {
    return hash === `$argon2id$fake$${password}`;
  }

  public async verifyDummy(_password: string): Promise<void> {
    this.dummyVerifyCalls += 1;
  }
}

class FakeClock implements Clock {
  public current: Date;

  constructor(initial: Date) {
    this.current = initial;
  }

  public now(): Date {
    return new Date(this.current.getTime());
  }

  public todayIsoDate(_timeZone: string): string {
    return this.current.toISOString().slice(0, 10);
  }
}

const passthroughUow: UnitOfWork = {
  runInTransaction: async (work) => work(),
  runAsUser: async (_userId, work) => work(),
  runAsSystem: async (work) => work(),
};

describe('Auth Module — Application Use Cases (unit, in-memory)', () => {
  function setup(options?: { registrationEnabled?: boolean; emailConfigured?: boolean }) {
    const userRepo = new InMemoryUserRepository();
    const sessionRepo = new InMemorySessionRepository();
    const tokenRepo = new InMemoryAuthActionTokenRepository();
    const hasher = new FakePasswordHasher();
    const tokenService = new CryptoTokenService();
    const emailSender = options?.emailConfigured === false ? new NoopEmailSender() : new InMemoryEmailSender();
    const eventBus = new InProcessDomainEventBus();
    const clock = new FakeClock(new Date('2026-06-01T12:00:00.000Z'));
    const appPublicUrl = 'https://finance.example.com';

    return {
      userRepo,
      sessionRepo,
      tokenRepo,
      hasher,
      tokenService,
      emailSender,
      eventBus,
      clock,
      register: new RegisterUserUseCase(
        userRepo,
        tokenRepo,
        hasher,
        tokenService,
        emailSender,
        passthroughUow,
        eventBus,
        clock,
        {
          registrationEnabled: options?.registrationEnabled ?? true,
          appPublicUrl,
        },
      ),
      verifyEmail: new VerifyEmailUseCase(userRepo, tokenRepo, tokenService, passthroughUow, eventBus, clock),
      resendVerification: new ResendVerificationEmailUseCase(
        userRepo,
        tokenRepo,
        tokenService,
        emailSender,
        passthroughUow,
        clock,
        appPublicUrl,
      ),
      requestReset: new RequestPasswordResetUseCase(
        userRepo,
        tokenRepo,
        tokenService,
        emailSender,
        passthroughUow,
        clock,
        appPublicUrl,
      ),
      resetPassword: new ResetPasswordUseCase(
        userRepo,
        sessionRepo,
        tokenRepo,
        hasher,
        tokenService,
        passthroughUow,
        clock,
      ),
      login: new LoginUserUseCase(userRepo, sessionRepo, hasher, tokenService, clock),
      logout: new LogoutUserUseCase(sessionRepo),
      authenticate: new AuthenticateSessionUseCase(sessionRepo, userRepo, tokenService, clock),
      deleteAccount: new DeleteAccountUseCase(userRepo, sessionRepo, hasher, passthroughUow, eventBus, clock),
      cleanup: new CleanupExpiredAuthDataUseCase(sessionRepo, tokenRepo, clock),
      bootstrapUser: new BootstrapUserUseCase(userRepo, hasher, passthroughUow, eventBus, clock),
      adminReset: new AdminResetPasswordUseCase(userRepo, sessionRepo, tokenRepo, hasher, passthroughUow, clock),
    };
  }

  it('registers unverified user, sends verification email, returns neutral response on duplicate, and unlocks login only after verification', async () => {
    const ctx = setup();
    const registeredEvents: UserRegisteredEvent[] = [];
    const verifiedEvents: EmailVerifiedEvent[] = [];
    ctx.eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      registeredEvents.push(event);
    });
    ctx.eventBus.subscribe<EmailVerifiedEvent>(EMAIL_VERIFIED_EVENT, async (event) => {
      verifiedEvents.push(event);
    });

    const regResult = await ctx.register.execute({
      name: '  Alice Bianchi ',
      email: 'Alice@Example.COM',
      password: 'SenhaSuperSegura123!',
    });

    expect(regResult.requiresEmailVerification).toBe(true);
    expect(registeredEvents).toHaveLength(1);
    expect(verifiedEvents).toHaveLength(0);
    expect(ctx.sessionRepo.count()).toBe(0);

    // Duplicate registration returns identical neutral response (anti-enumeration)
    const dupResult = await ctx.register.execute({
      name: 'Duplicate Alice',
      email: 'alice@example.com',
      password: 'OutraSenhaSegura123!',
    });
    expect(dupResult).toEqual(regResult);
    expect(ctx.userRepo.count()).toBe(1);

    // Wrong password before verification still returns 401 INVALID_CREDENTIALS (no leak)
    await expect(
      ctx.login.execute({ email: 'alice@example.com', password: 'WrongPassword123!' }),
    ).rejects.toMatchObject({ statusCode: 401, code: PUBLIC_DOMAIN_ERROR_CODES.INVALID_CREDENTIALS });

    // Correct password before verification returns 403 EMAIL_NOT_VERIFIED
    await expect(
      ctx.login.execute({ email: 'alice@example.com', password: 'SenhaSuperSegura123!' }),
    ).rejects.toMatchObject({ statusCode: 403, code: PUBLIC_DOMAIN_ERROR_CODES.EMAIL_NOT_VERIFIED });

    const sender = ctx.emailSender as InMemoryEmailSender;
    const token = sender.extractLastTokenFor('alice@example.com', 'verify-email');
    expect(token).toBeTruthy();

    await ctx.verifyEmail.execute({ token: token! });
    expect(verifiedEvents).toHaveLength(1);
    expect(verifiedEvents[0]?.payload.emailNormalized).toBe('alice@example.com');

    // Token is single-use
    await expect(ctx.verifyEmail.execute({ token: token! })).rejects.toMatchObject({
      statusCode: 400,
      code: PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
    });

    // Login now succeeds
    const login = await ctx.login.execute({
      email: 'alice@example.com',
      password: 'SenhaSuperSegura123!',
    });
    expect(login.user.email).toBe('alice@example.com');
    expect(ctx.sessionRepo.count()).toBe(1);
  });

  it('rejects registration when registrationEnabled is false', async () => {
    const ctx = setup({ registrationEnabled: false });
    await expect(
      ctx.register.execute({
        name: 'Blocked User',
        email: 'blocked@example.com',
        password: 'SenhaSuperSegura123!',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('invalidates prior verification token on resend and rejects expired verification tokens', async () => {
    const ctx = setup();
    await ctx.register.execute({
      name: 'Carlos',
      email: 'carlos@example.com',
      password: 'SenhaSuperSegura123!',
    });

    const sender = ctx.emailSender as InMemoryEmailSender;
    const firstToken = sender.extractLastTokenFor('carlos@example.com', 'verify-email')!;

    await ctx.resendVerification.execute({ email: 'carlos@example.com' });
    const secondToken = sender.extractLastTokenFor('carlos@example.com', 'verify-email')!;
    expect(secondToken).not.toBe(firstToken);

    // First token was invalidated
    await expect(ctx.verifyEmail.execute({ token: firstToken })).rejects.toMatchObject({
      code: PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
    });

    // Expire second token (> 24h)
    ctx.clock.current = new Date(ctx.clock.current.getTime() + EMAIL_VERIFICATION_TOKEN_TTL_MS + 1000);
    await expect(ctx.verifyEmail.execute({ token: secondToken })).rejects.toMatchObject({
      code: PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
    });
  });

  it('resets password via single-use 30-min token and revokes all active sessions', async () => {
    const ctx = setup();
    await ctx.bootstrapUser.execute({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'SenhaAntigaSuper123!',
    });

    const session1 = await ctx.login.execute({ email: 'bob@example.com', password: 'SenhaAntigaSuper123!' });
    const session2 = await ctx.login.execute({ email: 'bob@example.com', password: 'SenhaAntigaSuper123!' });
    expect(ctx.sessionRepo.count()).toBe(2);

    await ctx.requestReset.execute({ email: 'bob@example.com' });
    const sender = ctx.emailSender as InMemoryEmailSender;
    const resetToken = sender.extractLastTokenFor('bob@example.com', 'reset-password')!;
    expect(resetToken).toBeTruthy();

    await ctx.resetPassword.execute({
      token: resetToken,
      newPassword: 'NovaSenhaSuperForte123!',
    });

    // All sessions must be revoked immediately
    expect(ctx.sessionRepo.count()).toBe(0);
    expect(await ctx.authenticate.execute({ rawSessionToken: session1.sessionToken })).toBeNull();
    expect(await ctx.authenticate.execute({ rawSessionToken: session2.sessionToken })).toBeNull();

    // Old password rejected, new password accepted
    await expect(
      ctx.login.execute({ email: 'bob@example.com', password: 'SenhaAntigaSuper123!' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    const afterReset = await ctx.login.execute({ email: 'bob@example.com', password: 'NovaSenhaSuperForte123!' });
    expect(afterReset.user.email).toBe('bob@example.com');

    // Request another reset and verify 30-min expiry
    await ctx.requestReset.execute({ email: 'bob@example.com' });
    const expiredToken = sender.extractLastTokenFor('bob@example.com', 'reset-password')!;
    ctx.clock.current = new Date(ctx.clock.current.getTime() + PASSWORD_RESET_TOKEN_TTL_MS + 1000);
    await expect(
      ctx.resetPassword.execute({ token: expiredToken, newPassword: 'OutraSenhaForte123!' }),
    ).rejects.toMatchObject({ code: PUBLIC_DOMAIN_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN });
  });

  it('throttles session last_seen_at writes to 5-minute intervals and cleans up expired auth data', async () => {
    const ctx = setup();
    await ctx.bootstrapUser.execute({
      name: 'Clara',
      email: 'clara@example.com',
      password: 'SenhaSuperSegura123!',
    });

    const login = await ctx.login.execute({
      email: 'clara@example.com',
      password: 'SenhaSuperSegura123!',
    });

    // Advance 2 minutes (< 5 min throttle) -> must NOT touch last_seen_at
    ctx.clock.current = new Date(ctx.clock.current.getTime() + 2 * 60 * 1000);
    expect(await ctx.authenticate.execute({ rawSessionToken: login.sessionToken })).not.toBeNull();
    expect(ctx.sessionRepo.touchCount).toBe(0);

    // Advance to 5 minutes -> MUST touch last_seen_at once
    ctx.clock.current = new Date(ctx.clock.current.getTime() + SESSION_LAST_SEEN_THROTTLE_MS);
    expect(await ctx.authenticate.execute({ rawSessionToken: login.sessionToken })).not.toBeNull();
    expect(ctx.sessionRepo.touchCount).toBe(1);

    // Advance past idle timeout (> 24h) -> cleanup deletes expired session
    ctx.clock.current = new Date(ctx.clock.current.getTime() + SESSION_IDLE_TIMEOUT_MS + 1000);
    const cleaned = await ctx.cleanup.execute();
    expect(cleaned.deletedSessions).toBe(1);
    expect(ctx.sessionRepo.count()).toBe(0);

    // Absolute TTL expiration
    const login2 = await ctx.login.execute({
      email: 'clara@example.com',
      password: 'SenhaSuperSegura123!',
    });
    ctx.clock.current = new Date(ctx.clock.current.getTime() + SESSION_TTL_MS + 1000);
    expect(await ctx.authenticate.execute({ rawSessionToken: login2.sessionToken })).toBeNull();
  });

  it('supports CLI bootstrap and admin password reset even without SMTP configured', async () => {
    const ctx = setup({ registrationEnabled: false, emailConfigured: false });
    const created = await ctx.bootstrapUser.execute({
      name: 'Solo Owner',
      email: 'owner@local.test',
      password: 'SenhaInicialSegura1!',
    });
    expect(created.email).toBe('owner@local.test');

    const login = await ctx.login.execute({ email: 'owner@local.test', password: 'SenhaInicialSegura1!' });
    expect(login.user.id).toBe(created.id);

    // Forgot password fails cleanly with 503 when SMTP is not configured
    await expect(ctx.requestReset.execute({ email: 'owner@local.test' })).rejects.toMatchObject({
      statusCode: 503,
      code: PUBLIC_DOMAIN_ERROR_CODES.EMAIL_DELIVERY_NOT_CONFIGURED,
    });

    // Admin CLI reset updates password and revokes sessions
    await ctx.adminReset.execute({ email: 'owner@local.test', newPassword: 'NovaSenhaAdmin123!' });
    expect(ctx.sessionRepo.count()).toBe(0);
    const login2 = await ctx.login.execute({ email: 'owner@local.test', password: 'NovaSenhaAdmin123!' });
    expect(login2.user.id).toBe(created.id);
  });

  it('deletes account atomically, revokes all sessions, and emits AccountDeletionRequestedEvent', async () => {
    const ctx = setup();
    const user = await ctx.bootstrapUser.execute({
      name: 'Diana',
      email: 'diana@example.com',
      password: 'SenhaSuperSegura123!',
    });
    await ctx.login.execute({ email: 'diana@example.com', password: 'SenhaSuperSegura123!' });

    const deletionEvents: AccountDeletionRequestedEvent[] = [];
    ctx.eventBus.subscribe<AccountDeletionRequestedEvent>(ACCOUNT_DELETION_REQUESTED_EVENT, async (event) => {
      deletionEvents.push(event);
    });

    await expect(ctx.deleteAccount.execute({ actorUserId: user.id, password: 'WrongPassword!' })).rejects.toMatchObject(
      { statusCode: 401, code: 'INVALID_PASSWORD' },
    );

    await ctx.deleteAccount.execute({
      actorUserId: user.id,
      password: 'SenhaSuperSegura123!',
    });

    expect(deletionEvents).toHaveLength(1);
    expect(deletionEvents[0]?.payload).toEqual({
      userId: user.id,
      userName: 'Diana',
      emailNormalized: 'diana@example.com',
    });
    expect(ctx.userRepo.count()).toBe(0);
    expect(ctx.sessionRepo.count()).toBe(0);

    await expect(
      ctx.register.execute({ name: 'Eve', email: 'eve@example.com', password: 'short' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
