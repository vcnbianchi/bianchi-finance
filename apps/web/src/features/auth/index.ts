export {
  deleteAccountPermanently,
  fetchAuthConfig,
  fetchCurrentUser,
  loginWithPassword,
  logoutSession,
  registerAccount,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  updateProfilePreferences,
  verifyEmailToken,
} from './api/authApi.js';
export {
  AuthSessionProvider,
  useAuthSession,
  useOptionalAuthUser,
  type AuthSessionContextValue,
} from './hooks/AuthSessionProvider.js';
