import {
  API_ERROR_CODES,
  ERROR_CODES,
  isCsrfOrOriginErrorCode,
  isSessionExpiredErrorCode,
  type ErrorCode,
} from '@bianchi-finance/shared';

export interface ApiContractIssue {
  path: string;
  message: string;
}

export class ApiContractError extends Error {
  public readonly url: string;
  public readonly method: string;
  public readonly issues: ReadonlyArray<ApiContractIssue>;

  constructor(options: { url: string; method: string; issues: ReadonlyArray<ApiContractIssue> }) {
    const summary = options.issues
      .slice(0, 5)
      .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
      .join('; ');
    super(`Resposta fora do contrato esperado em ${options.method} ${options.url}${summary ? ` (${summary})` : ''}.`);
    this.name = 'ApiContractError';
    this.url = options.url;
    this.method = options.method;
    this.issues = options.issues;
  }
}

export interface ApiErrorOptions {
  message: string;
  status: number;
  code: ErrorCode;
  requestId?: string | null;
  details?: unknown;
  data?: Record<string, unknown>;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly requestId: string | null;
  public readonly details?: unknown;
  public readonly data?: Record<string, unknown>;

  constructor(options: ApiErrorOptions) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId ?? null;
    this.details = options.details;
    this.data = options.data;
  }

  public isCode(code: ErrorCode): boolean {
    return this.code === code;
  }

  public isSessionExpired(): boolean {
    return isSessionExpiredErrorCode(this.code);
  }

  public isCsrfOrOriginError(): boolean {
    return isCsrfOrOriginErrorCode(this.code);
  }
}

type SessionExpiredListener = (error: ApiError) => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

export function notifySessionExpired(error: ApiError): void {
  for (const listener of sessionExpiredListeners) {
    listener(error);
  }
}

export function defaultErrorCodeForStatus(status: number): ErrorCode {
  switch (status) {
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
    case 502:
    case 503:
    case 504:
      return ERROR_CODES.EXTERNAL_SERVICE_ERROR;
    default:
      return status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.BAD_REQUEST;
  }
}

const PUBLIC_ERROR_MESSAGES: Partial<Record<ErrorCode, string>> = {
  [API_ERROR_CODES.AUTH_REQUIRED]: 'Sua sessão expirou. Entre novamente para continuar.',
  [API_ERROR_CODES.INVALID_SESSION]: 'Sua sessão expirou. Entre novamente para continuar.',
  [API_ERROR_CODES.INVALID_CREDENTIALS]: 'E-mail ou senha inválidos.',
  [API_ERROR_CODES.INVALID_PASSWORD]: 'A senha informada está incorreta.',
  [API_ERROR_CODES.INVALID_CSRF_TOKEN]:
    'Sua sessão de segurança ficou desatualizada. Recarregue a página e tente novamente.',
  [API_ERROR_CODES.INVALID_ORIGIN]:
    'A origem desta requisição não foi autorizada. Recarregue a página e tente novamente.',
  [API_ERROR_CODES.REGISTRATION_FAILED]: 'Não foi possível concluir o cadastro com os dados informados.',
  [API_ERROR_CODES.REGISTRATION_CLOSED]: 'O cadastro de novas contas está desabilitado nesta instância.',
  [API_ERROR_CODES.EMAIL_NOT_VERIFIED]:
    'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada ou solicite um novo link.',
  [API_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN]: 'Este link é inválido ou já expirou. Solicite um novo.',
  [API_ERROR_CODES.EMAIL_DELIVERY_NOT_CONFIGURED]:
    'O envio de e-mails não está configurado nesta instância. Contate o administrador.',
  [API_ERROR_CODES.RATE_LIMIT_EXCEEDED]: 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.',
  [API_ERROR_CODES.INVALID_JSON_BODY]: 'Os dados enviados estão em um formato inválido.',
  [API_ERROR_CODES.INVALID_UUID]: 'O identificador informado é inválido.',
  [API_ERROR_CODES.PAYLOAD_TOO_LARGE]: 'O conteúdo enviado excede o tamanho máximo permitido.',
  [API_ERROR_CODES.PDF_FILE_TOO_LARGE]: 'O arquivo PDF excede o limite máximo de 10 MB.',
  [API_ERROR_CODES.INVALID_PDF_MIME_TYPE]: 'Envie apenas arquivos no formato PDF.',
  [API_ERROR_CODES.EMPTY_PDF_FILE]: 'O arquivo PDF selecionado está vazio.',
  [API_ERROR_CODES.MISSING_PDF_FILE]: 'Selecione um arquivo PDF antes de enviar.',
  [API_ERROR_CODES.INVALID_PDF_MAGIC_BYTES]: 'O arquivo selecionado não é um PDF válido.',
  [API_ERROR_CODES.MALFORMED_PDF_HEADER]: 'O arquivo PDF parece corrompido ou incompatível.',
  [API_ERROR_CODES.MALFORMED_PDF_STRUCTURE]: 'O arquivo PDF parece corrompido ou incompatível.',
  [API_ERROR_CODES.ENCRYPTED_PDF_UNSUPPORTED]:
    'PDFs protegidos por senha não são suportados. Remova a senha do arquivo e tente novamente.',
  [API_ERROR_CODES.DOCUMENT_NOT_FOUND]: 'Documento não encontrado.',
  [API_ERROR_CODES.DOCUMENT_STORAGE_NOT_FOUND]: 'O arquivo PDF não está mais disponível no armazenamento.',
  [API_ERROR_CODES.IMPORT_BATCH_ALREADY_EXISTS]: 'Já existe um lote de revisão aberto para este documento.',
  [API_ERROR_CODES.IMPORT_BATCH_NOT_IN_REVIEW]: 'Este lote de importação não está mais disponível para edição.',
  [API_ERROR_CODES.IMPORT_BATCH_ALREADY_CONFIRMED]: 'Este lote de importação já foi confirmado.',
  [API_ERROR_CODES.IMPORT_BATCH_DOCUMENT_DELETED]:
    'O documento vinculado a este lote foi excluído e não pode mais ser confirmado.',
  [API_ERROR_CODES.IDEMPOTENCY_KEY_ALREADY_USED]: 'Esta confirmação de importação já foi processada.',
  [API_ERROR_CODES.IMPORT_ITEM_ALREADY_IMPORTED]:
    'Este lançamento já foi importado anteriormente. Marque o item como Ignorar ou Vincular para evitar duplicidade.',
  [API_ERROR_CODES.VERSION_CONFLICT]:
    'Esta transação foi alterada por outra ação ou participante. Recarregue os dados antes de salvar novamente.',
  [API_ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT]:
    'Esta operação já foi enviada com outros dados. Feche e abra novamente o formulário para tentar de novo.',
  [API_ERROR_CODES.INVALID_IDEMPOTENCY_KEY]: 'Chave de segurança da operação inválida. Tente novamente.',
  [API_ERROR_CODES.CATEGORY_IN_USE]:
    'Esta categoria está em uso. Escolha se deseja reatribuir ou remover a categoria das transações.',
  [API_ERROR_CODES.CATEGORY_NAME_CONFLICT]: 'Já existe uma categoria com este nome.',
  [API_ERROR_CODES.RECONFIRMATION_REQUIRED]:
    'Esta transação compartilhada foi alterada e precisa da sua reconfirmação antes de continuar.',
  [API_ERROR_CODES.SHARED_EDIT_FORBIDDEN]:
    'Você não tem permissão para editar os campos compartilhados desta transação.',
  [API_ERROR_CODES.TOTAL_AMOUNT_OWNER_ONLY]: 'Apenas o proprietário da transação pode alterar o valor total.',
  [API_ERROR_CODES.PARTICIPANT_MANAGEMENT_OWNER_ONLY]: 'Apenas o proprietário pode gerenciar os participantes.',
  [API_ERROR_CODES.CANCEL_SHARED_OWNER_ONLY]: 'Apenas o proprietário pode cancelar esta transação compartilhada.',
  [API_ERROR_CODES.TRANSACTION_ALREADY_SHARED]: 'Esta transação já está compartilhada.',
  [API_ERROR_CODES.SHARE_INVITATION_ALREADY_RESPONDED]: 'Este convite de compartilhamento já foi respondido.',
  [API_ERROR_CODES.EXTERNAL_SERVICE_ERROR]:
    'Um serviço externo está temporariamente indisponível. Tente novamente em instantes.',
  [API_ERROR_CODES.INTERNAL_ERROR]: 'Erro interno inesperado. Tente novamente mais tarde.',
};

function appendRequestId(message: string, requestId: string | null): string {
  return requestId ? `${message} (Código: ${requestId})` : message;
}

export function resolveApiErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof ApiContractError) {
    return error.message;
  }

  if (error instanceof ApiError) {
    if (
      error.code === ERROR_CODES.EXTERNAL_SERVICE_ERROR ||
      error.code === ERROR_CODES.INTERNAL_ERROR ||
      error.status >= 500
    ) {
      const baseMessage =
        PUBLIC_ERROR_MESSAGES[error.code] ??
        (error.status >= 500 ? PUBLIC_ERROR_MESSAGES[ERROR_CODES.INTERNAL_ERROR]! : error.message || fallbackMessage);
      return appendRequestId(baseMessage, error.requestId);
    }

    if (error.code === ERROR_CODES.VALIDATION_ERROR) {
      return error.message.trim().length > 0 ? error.message : 'Dados inválidos. Revise os campos informados.';
    }

    const mapped = PUBLIC_ERROR_MESSAGES[error.code];
    if (mapped) {
      return mapped;
    }

    return error.message.trim().length > 0 ? error.message : fallbackMessage;
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return fallbackMessage;
}
