import { type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { formatApiError } from './errorResponseFormatter.js';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<FastifyRequest>();
    const reply = ctx.getResponse<FastifyReply>();

    const formatted = formatApiError(exception, String(request.id));

    if (formatted.shouldLogAsServerError) {
      request.log.error({ err: exception }, 'Unhandled request error');
    }

    void reply.status(formatted.statusCode).send(formatted.body);
  }
}
