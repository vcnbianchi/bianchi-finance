import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { TokenServicePort } from '../../application/ports/tokenServicePort.js';

export class CryptoTokenService implements TokenServicePort {
  public generateOpaqueToken(): string {
    return randomBytes(32).toString('base64url');
  }

  public sha256Hex(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  public timingSafeEqualHex(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }
}
