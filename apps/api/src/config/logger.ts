import type { FastifyLoggerOptions, FastifyRequest } from 'fastify';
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
  'description',
  'amountCents',
  'amount_cents',
  'totalAmountCents',
  'total_amount_cents',
  'storageKey',
  'storage_key',
  'rawPdfText',
  'raw_pdf_text',
  'pdfContent',
  'pdf_content',
  'secretAccessKey',
  'privateNotes',
  'private_notes',
  'invitedEmail',
  'invited_email',
  'invitedEmailNormalized',
  'invited_email_normalized',
  'shareAmountCents',
  'share_amount_cents',
  'ownerShareAmountCents',
  'owner_share_amount_cents',
  'myShareAmountCents',
  'my_share_amount_cents',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.csrfToken',
  '*.secret',
  '*.cookie',
  '*.authorization',
  '*.email',
  '*.description',
  '*.amountCents',
  '*.amount_cents',
  '*.totalAmountCents',
  '*.total_amount_cents',
  '*.storageKey',
  '*.storage_key',
  '*.rawPdfText',
  '*.raw_pdf_text',
  '*.pdfContent',
  '*.pdf_content',
  '*.secretAccessKey',
  '*.privateNotes',
  '*.private_notes',
  '*.invitedEmail',
  '*.invited_email',
  '*.invitedEmailNormalized',
  '*.invited_email_normalized',
  '*.shareAmountCents',
  '*.share_amount_cents',
  '*.ownerShareAmountCents',
  '*.owner_share_amount_cents',
  '*.myShareAmountCents',
  '*.my_share_amount_cents',
  '*.Key',
  '*.Resource',
  'err.Key',
  'err.Resource',
];

function stripQueryString(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return rawUrl;
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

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
    serializers: {
      req(request: FastifyRequest) {
        return {
          method: request.method,
          // Strip query params so financial filters like ?search=... never leak into logs (SEC-09).
          url: stripQueryString(request.url),
          hostname: request.hostname,
          remoteAddress: request.ip,
        };
      },
    },
    ...(stream ? { stream } : {}),
  };
}
