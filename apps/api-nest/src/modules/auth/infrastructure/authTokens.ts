export interface AuthModuleConfig {
  isProduction: boolean;
  allowedOrigin: string;
  authRateLimitMax: number;
  authRateLimitWindowMs: number;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');
export const PASSWORD_HASHER_PORT = Symbol('PASSWORD_HASHER_PORT');
export const TOKEN_SERVICE_PORT = Symbol('TOKEN_SERVICE_PORT');
export const USER_DIRECTORY_PORT = Symbol('USER_DIRECTORY_PORT');
