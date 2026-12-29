export {
  USER_REGISTERED_EVENT,
  EMAIL_VERIFIED_EVENT,
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type UserRegisteredEvent,
  type UserRegisteredPayload,
  type EmailVerifiedEvent,
  type EmailVerifiedPayload,
  type AccountDeletionRequestedEvent,
  type AccountDeletionRequestedPayload,
} from './domain/events/authEvents.js';
export type { EmailMessage, EmailSenderPort } from './application/ports/emailSenderPort.js';
export type { UserDirectoryEntry, UserDirectoryPort } from './application/ports/userDirectoryPort.js';
export { CleanupExpiredAuthDataUseCase } from './application/use-cases/cleanupExpiredAuthDataUseCase.js';
export { BootstrapUserUseCase } from './application/use-cases/bootstrapUserUseCase.js';
export { AdminResetPasswordUseCase } from './application/use-cases/adminResetPasswordUseCase.js';
export { AuthModule } from './infrastructure/auth.module.js';
export { EMAIL_SENDER_PORT, USER_DIRECTORY_PORT, type AuthModuleConfig } from './infrastructure/authTokens.js';
export { SmtpEmailSender, type SmtpEmailSenderConfig } from './infrastructure/adapters/smtpEmailSender.js';
export { NoopEmailSender } from './infrastructure/adapters/noopEmailSender.js';
export { InMemoryEmailSender } from './infrastructure/adapters/inMemoryEmailSender.js';
export {
  users,
  sessions,
  authActionTokens,
  type UserRecord,
  type SessionRecord,
  type AuthActionTokenRecord,
} from './infrastructure/schema.js';
export { SESSION_COOKIE_NAME, CSRF_COOKIE_NAME } from './presentation/constants/cookieNames.js';
export {
  AuthGuard,
  type AuthRequestContext,
  type AuthenticatedFastifyRequest,
} from './presentation/guards/authGuard.js';
export { CsrfGuard } from './presentation/guards/csrfGuard.js';
