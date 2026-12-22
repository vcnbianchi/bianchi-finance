import type { FastifyLoggerOptions } from 'fastify';
import type { PinoLoggerOptions } from 'fastify/types/logger.js';

export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  'passwordHash',
  'token',
  'csrfToken',
  'secret',
  'cookie',
  'authorization',
  'email',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.csrfToken',
  '*.secret',
  '*.cookie',
  '*.authorization',
  '*.email',
];

export function createLoggerOptions(
  level: string = 'info',
  stream?: NodeJS.WritableStream,
): FastifyLoggerOptions & PinoLoggerOptions {
  return {
    level,
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    ...(stream ? { stream } : {}),
  };
}
