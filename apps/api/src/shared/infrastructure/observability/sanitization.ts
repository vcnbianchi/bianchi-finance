const URL_CREDENTIALS_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s@:]+(?::[^/\s@]+)?@)/gi;
const HTTP_URL_QUERY_PATTERN = /\b(https?:\/\/[^\s?#]+)\?[^\s#]*/gi;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const AUTH_SCHEME_TOKEN_PATTERN = /\b(Bearer|Basic|Digest|Token)\s+[A-Za-z0-9._~+/=-]+/gi;
const COOKIE_HEADER_PATTERN = /\b(set-cookie|cookie)\s*:\s*[^\r\n]+/gi;
const QUOTED_SECRET_PAIR_PATTERN =
  /(["'])(password|passwd|newPassword|passwordHash|secret|secretAccessKey|token|csrfToken|api[_-]?key|access[_-]?key|authorization|cookie|set-cookie|email|description|privateNotes|private_notes|rawPdfText|raw_pdf_text|amountCents|amount_cents)\1\s*:\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?)/gi;
const SECRET_ASSIGNMENT_PATTERN =
  /\b(password|passwd|secret|token|api[_-]?key|access[_-]?key|authorization|cookie|set-cookie)\s*([=:])\s*(?!(?:Bearer|Basic|Digest|Token)\b)([^\s,;]+)/gi;
const DRIZZLE_FAILED_QUERY_PATTERN = /Failed query:\s*[\s\S]*?(?=\n\s*\n|$)/gi;
const SQL_PARAMS_PATTERN = /\bparams:\s*\[[^\]]*\]/gi;

export const DEFAULT_SANITIZED_MAX_LENGTH = 500;

export function stripUrlQuery(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

/**
 * Strips credentials, emails, auth tokens (Bearer/Basic/Digest/Token), Cookie headers,
 * quoted JSON secrets/financial fields, SQL query/params dumps, and HTTP query strings
 * from operational text before sending alerts or error telemetry (SEC-09 / T-09).
 */
export function sanitizeOperationalMessage(input: string, maxLength: number = DEFAULT_SANITIZED_MAX_LENGTH): string {
  const redacted = input
    .replace(DRIZZLE_FAILED_QUERY_PATTERN, 'Failed query: [REDACTED_SQL]')
    .replace(SQL_PARAMS_PATTERN, 'params: [REDACTED]')
    .replace(URL_CREDENTIALS_PATTERN, '$1[REDACTED]@')
    .replace(HTTP_URL_QUERY_PATTERN, '$1')
    .replace(COOKIE_HEADER_PATTERN, '$1: [REDACTED]')
    .replace(QUOTED_SECRET_PAIR_PATTERN, '"$2":"[REDACTED]"')
    .replace(AUTH_SCHEME_TOKEN_PATTERN, '$1 [REDACTED]')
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
