import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { ForbiddenError } from '../../../../shared/domain/errors/domainError.js';
import type { TokenServicePort } from '../../application/ports/tokenServicePort.js';
import { AUTH_CONFIG, type AuthModuleConfig, TOKEN_SERVICE_PORT } from '../../infrastructure/authTokens.js';
import type { AuthenticatedFastifyRequest } from './authGuard.js';

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    @Inject(AUTH_CONFIG) private readonly config: AuthModuleConfig,
    @Inject(TOKEN_SERVICE_PORT) private readonly tokenService: TokenServicePort,
  ) {}

  public canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedFastifyRequest>();

    const originHeader = request.headers.origin;
    if (originHeader && originHeader !== this.config.allowedOrigin) {
      throw new ForbiddenError('Origem da requisição não autorizada.', 'INVALID_ORIGIN');
    }

    const session = request.authSession;
    const headerToken = request.headers['x-csrf-token'];

    if (!session || typeof headerToken !== 'string' || headerToken.length === 0) {
      throw new ForbiddenError('Token CSRF ausente ou inválido.', 'INVALID_CSRF_TOKEN');
    }

    const candidateHash = this.tokenService.sha256Hex(headerToken);
    if (!this.tokenService.timingSafeEqualHex(candidateHash, session.csrfTokenHash)) {
      throw new ForbiddenError('Token CSRF ausente ou inválido.', 'INVALID_CSRF_TOKEN');
    }

    return true;
  }
}
