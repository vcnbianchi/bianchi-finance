import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';

export const USER_REGISTERED_EVENT = 'auth.user_registered' as const;
export const EMAIL_VERIFIED_EVENT = 'auth.email_verified' as const;
export const ACCOUNT_DELETION_REQUESTED_EVENT = 'auth.account_deletion_requested' as const;

export interface UserRegisteredPayload {
  userId: string;
  emailNormalized: string;
}

export type UserRegisteredEvent = DomainEvent<typeof USER_REGISTERED_EVENT, UserRegisteredPayload>;

export interface EmailVerifiedPayload {
  userId: string;
  emailNormalized: string;
}

export type EmailVerifiedEvent = DomainEvent<typeof EMAIL_VERIFIED_EVENT, EmailVerifiedPayload>;

export interface AccountDeletionRequestedPayload {
  userId: string;
  userName: string;
  emailNormalized: string;
}

export type AccountDeletionRequestedEvent = DomainEvent<
  typeof ACCOUNT_DELETION_REQUESTED_EVENT,
  AccountDeletionRequestedPayload
>;
