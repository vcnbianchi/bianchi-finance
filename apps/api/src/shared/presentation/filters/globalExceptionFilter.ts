import { type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { NoopObservabilityService, type ObservabilityPort } from '../../application/ports/observabilityPort.js';
import { formatApiError } from './errorResponseFormatter.js';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly observability: ObservabilityPort;

  constructor(observability: ObservabilityPort = new NoopObservabilityService()) {
    this.observability = observability;
  }

  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<FastifyRequest>();
    const reply = ctx.getResponse<FastifyReply>();

    const requestId = String(request.id);
    const formatted = formatApiError(exception, requestId);

    if (formatted.shouldLogAsServerError) {
      request.log.error({ err: exception }, 'Unhandled request error');
      const routePattern = request.routeOptions?.url || request.url;
      void this.observability
        .reportServerError({
          error: exception,
          requestId,
          errorCode: formatted.body.code,
          statusCode: formatted.statusCode,
          method: request.method,
          path: routePattern,
          component: 'http',
        })
        .catch((obsError) => {
          request.log.warn({ err: obsError }, 'Failed to report server error to observability provider');
        });
    }

    void reply.status(formatted.statusCode).send(formatted.body);
  }
}
