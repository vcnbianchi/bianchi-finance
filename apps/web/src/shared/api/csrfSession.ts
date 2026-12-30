const CSRF_COOKIE_NAME = 'bf_csrf';

let memoryCsrfToken: string | null = null;

export function setMemoryCsrfToken(token: string | null): void {
  memoryCsrfToken = token && token.trim().length > 0 ? token : null;
}

export function getMemoryCsrfToken(): string | null {
  return memoryCsrfToken;
}

export function clearMemoryCsrfToken(): void {
  memoryCsrfToken = null;
}

export function readCookieFromString(cookieHeader: string, name: string): string | null {
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [rawKey, ...rawValParts] = part.trim().split('=');
    if (rawKey === name && rawValParts.length > 0) {
      return decodeURIComponent(rawValParts.join('='));
    }
  }
  return null;
}

export function getCsrfTokenFromDocument(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  return readCookieFromString(document.cookie, CSRF_COOKIE_NAME);
}

export function resolveCsrfToken(csrfTokenOverride?: string | null): string | null {
  return csrfTokenOverride ?? getCsrfTokenFromDocument() ?? memoryCsrfToken;
}

export function buildCsrfHeaders(csrfTokenOverride?: string | null): Record<string, string> {
  const token = resolveCsrfToken(csrfTokenOverride);
  return token ? { 'x-csrf-token': token } : {};
}
