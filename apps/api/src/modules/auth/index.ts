export {
  USER_REGISTERED_EVENT,
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type UserRegisteredEvent,
  type UserRegisteredPayload,
  type AccountDeletionRequestedEvent,
  type AccountDeletionRequestedPayload,
} from './domain/events/authEvents.js';
export type {
  UserDirectoryEntry,
  UserDirectoryPort,
} from './application/ports/userDirectoryPort.js';
export { AuthModule } from './infrastructure/auth.module.js';
export { USER_DIRECTORY_PORT, type AuthModuleConfig } from './infrastructure/authTokens.js';
export { users, sessions, type UserRecord, type SessionRecord } from './infrastructure/schema.js';
export { SESSION_COOKIE_NAME, CSRF_COOKIE_NAME } from './presentation/constants/cookieNames.js';
export {
  AuthGuard,
  type AuthRequestContext,
  type AuthenticatedFastifyRequest,
} from './presentation/guards/authGuard.js';
export { CsrfGuard } from './presentation/guards/csrfGuard.js';
