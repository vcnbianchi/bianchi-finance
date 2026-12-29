import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ERROR_CODES, TooManyRequestsError } from '../../../../shared/domain/errors/domainError.js';
import { AUTH_CONFIG, type AuthModuleConfig } from '../../infrastructure/authTokens.js';

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthModuleConfig) {}

  public canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const routeKey = `${request.method}:${request.routeOptions?.url ?? request.url}`;
    const ip = request.ip ?? 'unknown';
    const key = `${routeKey}:${ip}`;
    const nowMs = Date.now();

    const current = this.buckets.get(key);
    if (!current || nowMs >= current.resetAtMs) {
      this.buckets.set(key, {
        count: 1,
        resetAtMs: nowMs + this.config.authRateLimitWindowMs,
      });
      return true;
    }

    if (current.count >= this.config.authRateLimitMax) {
      throw new TooManyRequestsError(
        'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.',
        ERROR_CODES.RATE_LIMIT_EXCEEDED,
      );
    }

    current.count += 1;
    return true;
  }
}
