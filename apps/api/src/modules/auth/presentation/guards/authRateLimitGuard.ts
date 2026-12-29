import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ERROR_CODES, TooManyRequestsError } from '../../../../shared/domain/errors/domainError.js';
import { AUTH_CONFIG, type AuthModuleConfig } from '../../infrastructure/authTokens.js';

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const MAX_RATE_LIMIT_BUCKETS = 10_000;
const SWEEP_INTERVAL_CALLS = 250;

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private callsSinceSweep = 0;

  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthModuleConfig) {}

  public canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const routeKey = `${request.method}:${request.routeOptions?.url ?? request.url}`;
    const ip = request.ip ?? 'unknown';
    const nowMs = Date.now();

    this.callsSinceSweep += 1;
    if (this.callsSinceSweep >= SWEEP_INTERVAL_CALLS || this.buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
      this.sweepExpired(nowMs);
      this.callsSinceSweep = 0;
    }

    const keys = [`${routeKey}:ip:${ip}`];
    const bodyEmail = this.extractNormalizedEmail(request.body);
    if (bodyEmail) {
      keys.push(`${routeKey}:email:${bodyEmail}`);
    }

    // Check all keys first before incrementing so a blocked key does not needlessly penalize another.
    for (const key of keys) {
      const current = this.buckets.get(key);
      if (current && nowMs < current.resetAtMs && current.count >= this.config.authRateLimitMax) {
        throw new TooManyRequestsError(
          'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.',
          ERROR_CODES.RATE_LIMIT_EXCEEDED,
        );
      }
    }

    for (const key of keys) {
      this.incrementKey(key, nowMs);
    }

    return true;
  }

  private incrementKey(key: string, nowMs: number): void {
    const current = this.buckets.get(key);
    if (!current || nowMs >= current.resetAtMs) {
      this.ensureCapacity();
      this.buckets.set(key, {
        count: 1,
        resetAtMs: nowMs + this.config.authRateLimitWindowMs,
      });
      return;
    }

    current.count += 1;
  }

  private sweepExpired(nowMs: number): void {
    for (const [key, bucket] of this.buckets.entries()) {
      if (nowMs >= bucket.resetAtMs) {
        this.buckets.delete(key);
      }
    }
  }

  private ensureCapacity(): void {
    while (this.buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }

  private extractNormalizedEmail(body: unknown): string | null {
    if (typeof body !== 'object' || body === null) return null;
    const rawEmail = (body as Record<string, unknown>).email;
    if (typeof rawEmail !== 'string') return null;
    const normalized = rawEmail.trim().toLowerCase();
    return normalized.length > 0 && normalized.length <= 254 ? normalized : null;
  }
}
