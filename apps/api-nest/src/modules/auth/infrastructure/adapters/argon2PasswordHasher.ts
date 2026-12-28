import argon2 from 'argon2';
import type { PasswordHasherPort } from '../../application/ports/passwordHasherPort.js';

// Valid Argon2id PHC hash used when user does not exist to equalize login timing.
const DUMMY_ARGON2ID_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$MTIzNDU2Nzg5MDEyMzQ1Ng$7u4u1p9sR4vP9a2d5f8h1j3k5l7m9n1p3q5r7s9t1u0';

export class Argon2PasswordHasher implements PasswordHasherPort {
  public async hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
  }

  public async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  public async verifyDummy(password: string): Promise<void> {
    try {
      await argon2.verify(DUMMY_ARGON2ID_HASH, password);
    } catch {
      // Intentionally ignored — only equalizes CPU/memory work.
    }
  }
}
