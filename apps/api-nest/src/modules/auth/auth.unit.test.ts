import { describe, expect, it } from 'vitest';
import type { Clock } from '../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../shared/application/ports/unitOfWork.js';
import { UnauthorizedError, ValidationError } from '../../shared/domain/errors/domainError.js';
import { InProcessDomainEventBus } from '../../shared/infrastructure/events/inProcessDomainEventBus.js';
import type { PasswordHasherPort } from './application/ports/passwordHasherPort.js';
import { AuthenticateSessionUseCase } from './application/use-cases/authenticateSessionUseCase.js';
import { DeleteAccountUseCase } from './application/use-cases/deleteAccountUseCase.js';
import { LoginUserUseCase } from './application/use-cases/loginUserUseCase.js';
import { LogoutUserUseCase } from './application/use-cases/logoutUserUseCase.js';
import { RegisterUserUseCase } from './application/use-cases/registerUserUseCase.js';
import { SESSION_IDLE_TIMEOUT_MS, SESSION_TTL_MS } from './domain/entities/session.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  USER_REGISTERED_EVENT,
  type AccountDeletionRequestedEvent,
  type UserRegisteredEvent,
} from './domain/events/authEvents.js';
import { CryptoTokenService } from './infrastructure/adapters/cryptoTokenService.js';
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

  public todayIsoBrt(): string {
    return this.current.toISOString().slice(0, 10);
  }
}

const passthroughUow: UnitOfWork = {
  runInTransaction: async (work) => work(),
};

describe('Auth Module — Application Use Cases (unit, in-memory)', () => {
  function setup() {
    const userRepo = new InMemoryUserRepository();
    const sessionRepo = new InMemorySessionRepository();
    const hasher = new FakePasswordHasher();
    const tokenService = new CryptoTokenService();
    const eventBus = new InProcessDomainEventBus();
    const clock = new FakeClock(new Date('2026-06-01T12:00:00.000Z'));

    return {
      userRepo,
      sessionRepo,
      hasher,
      tokenService,
      eventBus,
      clock,
      register: new RegisterUserUseCase(
        userRepo,
        sessionRepo,
        hasher,
        tokenService,
        passthroughUow,
        eventBus,
        clock,
      ),
      login: new LoginUserUseCase(userRepo, sessionRepo, hasher, tokenService, clock),
      logout: new LogoutUserUseCase(sessionRepo),
      authenticate: new AuthenticateSessionUseCase(sessionRepo, userRepo, tokenService, clock),
      deleteAccount: new DeleteAccountUseCase(
        userRepo,
        sessionRepo,
        hasher,
        passthroughUow,
        eventBus,
        clock,
      ),
    };
  }

  it('registers user, emits UserRegisteredEvent, creates session, and returns neutral error on duplicate email', async () => {
    const ctx = setup();
    const emitted: UserRegisteredEvent[] = [];
    ctx.eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      emitted.push(event);
    });

    const result = await ctx.register.execute({
      name: '  Alice Bianchi ',
      email: 'Alice@Example.COM',
      password: 'SenhaSuperSegura123!',
    });

    expect(result.user.name).toBe('Alice Bianchi');
    expect(result.user.email).toBe('alice@example.com');
    expect(emitted).toHaveLength(1);
    expect(emitted[0]?.payload).toEqual({
      userId: result.user.id,
      emailNormalized: 'alice@example.com',
    });
    expect(ctx.sessionRepo.count()).toBe(1);

    await expect(
      ctx.register.execute({
        name: 'Duplicate Alice',
        email: 'alice@example.com',
        password: 'OutraSenhaSegura123!',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'REGISTRATION_FAILED',
      message: 'Não foi possível concluir o cadastro com os dados informados.',
    });
  });

  it('rotates previous session on login and runs dummy hash verification for unknown emails', async () => {
    const ctx = setup();
    const reg = await ctx.register.execute({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'SenhaSuperSegura123!',
    });

    await expect(
      ctx.login.execute({ email: 'nobody@example.com', password: 'WrongPassword123!' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(ctx.hasher.dummyVerifyCalls).toBe(1);

    const login = await ctx.login.execute({
      email: 'bob@example.com',
      password: 'SenhaSuperSegura123!',
      previousSessionToken: reg.sessionToken,
    });

    expect(login.sessionToken).not.toBe(reg.sessionToken);
    expect(await ctx.authenticate.execute({ rawSessionToken: reg.sessionToken })).toBeNull();
    expect((await ctx.authenticate.execute({ rawSessionToken: login.sessionToken }))?.user.id).toBe(
      reg.user.id,
    );
  });

  it('rejects and deletes idle-expired and absolute-TTL-expired sessions', async () => {
    const ctx = setup();
    const reg = await ctx.register.execute({
      name: 'Clara',
      email: 'clara@example.com',
      password: 'SenhaSuperSegura123!',
    });

    // Advance past idle timeout (> 24h)
    ctx.clock.current = new Date(ctx.clock.current.getTime() + SESSION_IDLE_TIMEOUT_MS + 1000);
    expect(await ctx.authenticate.execute({ rawSessionToken: reg.sessionToken })).toBeNull();
    expect(ctx.sessionRepo.count()).toBe(0);

    // Re-login and advance past absolute TTL (> 7d)
    const login = await ctx.login.execute({
      email: 'clara@example.com',
      password: 'SenhaSuperSegura123!',
    });
    ctx.clock.current = new Date(ctx.clock.current.getTime() + SESSION_TTL_MS + 1000);
    expect(await ctx.authenticate.execute({ rawSessionToken: login.sessionToken })).toBeNull();
    expect(ctx.sessionRepo.count()).toBe(0);
  });

  it('deletes account atomically, revokes all sessions, and emits AccountDeletionRequestedEvent', async () => {
    const ctx = setup();
    const reg = await ctx.register.execute({
      name: 'Diana',
      email: 'diana@example.com',
      password: 'SenhaSuperSegura123!',
    });

    const deletionEvents: AccountDeletionRequestedEvent[] = [];
    ctx.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        deletionEvents.push(event);
      },
    );

    await expect(
      ctx.deleteAccount.execute({ actorUserId: reg.user.id, password: 'WrongPassword!' }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_PASSWORD' });

    await ctx.deleteAccount.execute({
      actorUserId: reg.user.id,
      password: 'SenhaSuperSegura123!',
    });

    expect(deletionEvents).toHaveLength(1);
    expect(deletionEvents[0]?.payload).toEqual({
      userId: reg.user.id,
      userName: 'Diana',
      emailNormalized: 'diana@example.com',
    });
    expect(ctx.userRepo.count()).toBe(0);
    expect(ctx.sessionRepo.count()).toBe(0);

    // Ensure short password is rejected by RegisterUserUseCase
    await expect(
      ctx.register.execute({ name: 'Eve', email: 'eve@example.com', password: 'short' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
