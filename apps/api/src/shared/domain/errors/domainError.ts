import {
  API_ERROR_CODES,
  ERROR_CODES,
  PUBLIC_DOMAIN_ERROR_CODES,
  type ErrorCode,
  type PublicDomainErrorCode,
  type PublicErrorCode,
  type StandardErrorCode,
} from '@bianchi-finance/shared';

export {
  API_ERROR_CODES,
  ERROR_CODES,
  PUBLIC_DOMAIN_ERROR_CODES,
  type ErrorCode,
  type PublicDomainErrorCode,
  type PublicErrorCode,
  type StandardErrorCode,
};

export interface DomainErrorOptions {
  code: ErrorCode;
  statusCode: number;
  message: string;
  details?: unknown;
  cause?: unknown;
}

export class DomainError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(options: DomainErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.details = options.details;
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.VALIDATION_ERROR, details?: unknown) {
    super({ statusCode: 400, code, message, details });
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.UNAUTHORIZED, details?: unknown) {
    super({ statusCode: 401, code, message, details });
  }
}

export class ForbiddenError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.FORBIDDEN, details?: unknown) {
    super({ statusCode: 403, code, message, details });
  }
}

export class NotFoundError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.NOT_FOUND, details?: unknown) {
    super({ statusCode: 404, code, message, details });
  }
}

export class ConflictError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.CONFLICT, details?: unknown) {
    super({ statusCode: 409, code, message, details });
  }
}

export class PayloadTooLargeError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.PAYLOAD_TOO_LARGE, details?: unknown) {
    super({ statusCode: 413, code, message, details });
  }
}

export class UnprocessableEntityError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.UNPROCESSABLE_ENTITY, details?: unknown) {
    super({ statusCode: 422, code, message, details });
  }
}

export class TooManyRequestsError extends DomainError {
  constructor(message: string, code: ErrorCode = ERROR_CODES.RATE_LIMIT_EXCEEDED, details?: unknown) {
    super({ statusCode: 429, code, message, details });
  }
}

export class ExternalServiceError extends DomainError {
  constructor(
    message: string,
    code: ErrorCode = ERROR_CODES.EXTERNAL_SERVICE_ERROR,
    statusCode: 502 | 503 = 502,
    details?: unknown,
    cause?: unknown,
  ) {
    super({ statusCode, code, message, details, cause });
  }
}
