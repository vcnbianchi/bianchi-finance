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
  verifyEmailToken,
} from './api/authApi.js';
export { AuthSessionProvider, useAuthSession, type AuthSessionContextValue } from './hooks/AuthSessionProvider.js';
