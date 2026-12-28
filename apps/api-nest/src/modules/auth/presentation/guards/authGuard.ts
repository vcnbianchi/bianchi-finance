import type { AuthUser } from '@bianchi-finance/shared';
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { UnauthorizedError } from '../../../../shared/domain/errors/domainError.js';
import { AuthenticateSessionUseCase } from '../../application/use-cases/authenticateSessionUseCase.js';
import { SESSION_COOKIE_NAME } from '../constants/cookieNames.js';

export interface AuthRequestContext {
  authUser: AuthUser | null;
  authSession: { id: string; csrfTokenHash: string } | null;
}

export type AuthenticatedFastifyRequest = FastifyRequest & AuthRequestContext;

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AuthenticateSessionUseCase)
    private readonly authenticateSessionUseCase: AuthenticateSessionUseCase,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedFastifyRequest>();
    const rawToken = request.cookies?.[SESSION_COOKIE_NAME];

    if (!rawToken) {
      throw new UnauthorizedError('Autenticação necessária.', 'AUTH_REQUIRED');
    }

    const active = await this.authenticateSessionUseCase.execute({ rawSessionToken: rawToken });
    if (!active) {
      throw new UnauthorizedError('Sessão inválida ou expirada.', 'INVALID_SESSION');
    }

    request.authUser = active.user;
    request.authSession = {
      id: active.sessionId,
      csrfTokenHash: active.csrfTokenHash,
    };

    return true;
  }
}
