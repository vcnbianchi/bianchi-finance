import { HttpException } from '@nestjs/common';
import { DomainError, ERROR_CODES, type ErrorCode } from '../../domain/errors/domainError.js';

export interface ApiErrorBody {
  error: string;
  code: ErrorCode;
  requestId: string;
  details?: unknown;
  transactionCount?: number;
}

export interface FormattedApiError {
  statusCode: number;
  body: ApiErrorBody;
  shouldLogAsServerError: boolean;
}

function defaultCodeForStatus(statusCode: number): ErrorCode {
  switch (statusCode) {
    case 400:
      return ERROR_CODES.BAD_REQUEST;
    case 401:
      return ERROR_CODES.UNAUTHORIZED;
    case 403:
      return ERROR_CODES.FORBIDDEN;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 409:
      return ERROR_CODES.CONFLICT;
    case 413:
      return ERROR_CODES.PAYLOAD_TOO_LARGE;
    case 422:
      return ERROR_CODES.UNPROCESSABLE_ENTITY;
    case 429:
      return ERROR_CODES.RATE_LIMIT_EXCEEDED;
    default:
      return statusCode >= 400 && statusCode < 500
        ? ERROR_CODES.BAD_REQUEST
        : ERROR_CODES.INTERNAL_ERROR;
  }
}

function defaultMessageForClientStatus(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'Requisição inválida.';
    case 401:
      return 'Autenticação obrigatória.';
    case 403:
      return 'Acesso negado.';
    case 404:
      return 'Recurso não encontrado.';
    case 409:
      return 'Conflito ao processar a operação.';
    case 413:
      return 'Payload excede o tamanho máximo permitido.';
    case 422:
      return 'Dados não processáveis.';
    case 429:
      return 'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.';
    default:
      return 'Não foi possível processar a requisição.';
  }
}

function extractRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

export function formatApiError(exception: unknown, requestId: string): FormattedApiError {
  if (exception instanceof DomainError) {
    const detailsRecord = extractRecord(exception.details);
    const transactionCount =
      typeof detailsRecord?.transactionCount === 'number'
        ? detailsRecord.transactionCount
        : undefined;

    return {
      statusCode: exception.statusCode,
      body: {
        error: exception.message,
        code: exception.code,
        requestId,
        ...(exception.details !== undefined ? { details: exception.details } : {}),
        ...(transactionCount !== undefined ? { transactionCount } : {}),
      },
      shouldLogAsServerError: exception.statusCode >= 500,
    };
  }

  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    const responseObj = extractRecord(response);

    if (statusCode >= 500) {
      return {
        statusCode: 500,
        body: {
          error: 'Erro interno inesperado. Tente novamente mais tarde.',
          code: ERROR_CODES.INTERNAL_ERROR,
          requestId,
        },
        shouldLogAsServerError: true,
      };
    }

    const rawMessage =
      typeof response === 'string'
        ? response
        : typeof responseObj?.error === 'string' && responseObj.error !== exception.name
          ? responseObj.error
          : Array.isArray(responseObj?.message) && typeof responseObj.message[0] === 'string'
            ? responseObj.message[0]
            : typeof responseObj?.message === 'string'
              ? responseObj.message
              : defaultMessageForClientStatus(statusCode);

    const code =
      typeof responseObj?.code === 'string' && responseObj.code.length > 0
        ? responseObj.code
        : defaultCodeForStatus(statusCode);

    return {
      statusCode,
      body: {
        error: rawMessage,
        code,
        requestId,
        ...(responseObj?.details !== undefined ? { details: responseObj.details } : {}),
      },
      shouldLogAsServerError: false,
    };
  }

  const errorObj = extractRecord(exception);
  const statusCode = typeof errorObj?.statusCode === 'number' ? errorObj.statusCode : 500;
  const fastifyCode = typeof errorObj?.code === 'string' ? errorObj.code : undefined;

  if (statusCode === 429) {
    return {
      statusCode: 429,
      body: {
        error: 'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.',
        code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
        requestId,
      },
      shouldLogAsServerError: false,
    };
  }

  if (
    fastifyCode === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
    fastifyCode === 'FST_ERR_CTP_EMPTY_JSON_BODY'
  ) {
    return {
      statusCode: 400,
      body: {
        error: 'Corpo JSON inválido.',
        code: ERROR_CODES.INVALID_JSON_BODY,
        requestId,
      },
      shouldLogAsServerError: false,
    };
  }

  if (fastifyCode === 'FST_ERR_CTP_BODY_TOO_LARGE' || statusCode === 413) {
    return {
      statusCode: 413,
      body: {
        error: 'Payload excede o tamanho máximo permitido.',
        code: ERROR_CODES.PAYLOAD_TOO_LARGE,
        requestId,
      },
      shouldLogAsServerError: false,
    };
  }

  if (statusCode >= 400 && statusCode < 500) {
    const rawMessage =
      typeof errorObj?.message === 'string' && errorObj.message.trim().length > 0
        ? errorObj.message
        : defaultMessageForClientStatus(statusCode);

    const isFastifyInternalCode = fastifyCode?.startsWith('FST_ERR_') ?? false;
    const message = isFastifyInternalCode ? defaultMessageForClientStatus(statusCode) : rawMessage;

    return {
      statusCode,
      body: {
        error: message,
        code:
          fastifyCode && !isFastifyInternalCode ? fastifyCode : defaultCodeForStatus(statusCode),
        requestId,
      },
      shouldLogAsServerError: false,
    };
  }

  return {
    statusCode: 500,
    body: {
      error: 'Erro interno inesperado. Tente novamente mais tarde.',
      code: ERROR_CODES.INTERNAL_ERROR,
      requestId,
    },
    shouldLogAsServerError: true,
  };
}
