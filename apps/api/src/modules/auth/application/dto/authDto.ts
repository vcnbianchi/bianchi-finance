import type { AuthUser } from '@bianchi-finance/shared';

export interface AuthSessionResult {
  user: AuthUser;
  sessionId: string;
  sessionToken: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface ActiveSessionContext {
  sessionId: string;
  csrfTokenHash: string;
  user: AuthUser;
}
