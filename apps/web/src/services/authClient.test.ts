import { describe, expect, it } from 'vitest';
import { readCookieFromString } from './authClient';

describe('authClient cookie helpers', () => {
  it('extracts bf_csrf token from cookie string', () => {
    expect(readCookieFromString('other=1; bf_csrf=tok%2F123%3D; foo=bar', 'bf_csrf')).toBe(
      'tok/123=',
    );
  });

  it('returns null when cookie is absent', () => {
    expect(readCookieFromString('other=1; foo=bar', 'bf_csrf')).toBeNull();
  });
});
