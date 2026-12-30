import { afterEach, describe, expect, it } from 'vitest';
import {
  buildCsrfHeaders,
  clearMemoryCsrfToken,
  getMemoryCsrfToken,
  readCookieFromString,
  resolveCsrfToken,
  setMemoryCsrfToken,
} from './csrfSession.js';

describe('csrfSession', () => {
  afterEach(() => {
    clearMemoryCsrfToken();
    document.cookie = 'bf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('reads cookie values accurately from cookie header string', () => {
    expect(readCookieFromString('foo=bar; bf_csrf=tok%3D123; baz=1', 'bf_csrf')).toBe('tok=123');
    expect(readCookieFromString('foo=bar', 'bf_csrf')).toBeNull();
  });

  it('uses memory fallback when cookie is absent and clears cleanly on logout', () => {
    setMemoryCsrfToken('mem-token-1');
    expect(getMemoryCsrfToken()).toBe('mem-token-1');
    expect(buildCsrfHeaders()).toEqual({ 'x-csrf-token': 'mem-token-1' });

    clearMemoryCsrfToken();
    expect(getMemoryCsrfToken()).toBeNull();
    expect(buildCsrfHeaders()).toEqual({});
  });

  it('prefers explicit override, then document cookie, then memory token', () => {
    setMemoryCsrfToken('mem-token');
    document.cookie = 'bf_csrf=cookie-token; path=/';

    expect(resolveCsrfToken('override-token')).toBe('override-token');
    expect(resolveCsrfToken()).toBe('cookie-token');

    document.cookie = 'bf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    expect(resolveCsrfToken()).toBe('mem-token');
  });
});
