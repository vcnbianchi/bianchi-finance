const URL_CREDENTIALS_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s@:]+(?::[^/\s@]+)?@)/gi;
const HTTP_URL_QUERY_PATTERN = /\b(https?:\/\/[^\s?#]+)\?[^\s#]*/gi;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BEARER_TOKEN_PATTERN = /\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi;
const SECRET_ASSIGNMENT_PATTERN =
  /\b(password|passwd|secret|token|api[_-]?key|access[_-]?key|authorization|cookie)\s*([=:])\s*(?!Bearer\b)([^\s,;]+)/gi;

export const DEFAULT_SANITIZED_MAX_LENGTH = 500;

export function stripUrlQuery(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

/**
 * Strips credentials, emails, bearer tokens, secret assignments, and HTTP query strings
 * from operational text before sending alerts or error telemetry (SEC-09 / T-09).
 */
export function sanitizeOperationalMessage(input: string, maxLength: number = DEFAULT_SANITIZED_MAX_LENGTH): string {
  const redacted = input
    .replace(URL_CREDENTIALS_PATTERN, '$1[REDACTED]@')
    .replace(HTTP_URL_QUERY_PATTERN, '$1')
    .replace(BEARER_TOKEN_PATTERN, '$1 [REDACTED]')
    .replace(SECRET_ASSIGNMENT_PATTERN, '$1$2[REDACTED]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(/\s+/g, ' ')
    .trim();

  if (redacted.length <= maxLength) {
    return redacted;
  }

  return `${redacted.slice(0, Math.max(0, maxLength - 3))}...`;
}

export function sanitizeErrorSummary(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return {
      name: sanitizeOperationalMessage(error.name || 'Error', 80),
      message: sanitizeOperationalMessage(error.message || 'Unexpected error'),
    };
  }
  return {
    name: 'UnknownError',
    message: sanitizeOperationalMessage(String(error)),
  };
}

export function sanitizeHeaderAscii(input: string, maxLength: number = 120): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, maxLength);
}
