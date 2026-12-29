export * from './errors.js';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key' as const;
export const DEFAULT_CURRENCY_CODE = 'BRL' as const;
export const DEFAULT_LOCALE = 'pt-BR' as const;
export const DEFAULT_TIMEZONE = 'America/Sao_Paulo' as const;
export const ANONYMIZED_USER_LABEL = 'Usuário removido' as const;
export const ANONYMIZED_EMAIL_DOMAIN = '@anonymized.local' as const;

export function isAnonymizedPlaceholderEmail(email: string): boolean {
  return email.endsWith(ANONYMIZED_EMAIL_DOMAIN);
}
export const PASSWORD_MIN_LENGTH = 10 as const;
export const MIN_INSTALLMENTS = 2 as const;
export const MAX_INSTALLMENTS = 120 as const;
export const MAX_IMPORTED_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const IMPORTED_DOCUMENT_TYPES = ['statement', 'bank_extract', 'receipt'] as const;

export type ImportedDocumentType = (typeof IMPORTED_DOCUMENT_TYPES)[number];

export const IMPORTED_DOCUMENT_TYPE_LABELS: Record<ImportedDocumentType, string> = {
  statement: 'Fatura de cartão',
  bank_extract: 'Extrato bancário',
  receipt: 'Cupom / comprovante fiscal',
};

export interface ImportedDocumentDto {
  id: string;
  documentType: ImportedDocumentType;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  createdAt: string;
}

export interface UploadImportedDocumentResponse {
  document: ImportedDocumentDto;
  isDuplicateUpload: boolean;
  duplicateOfDocumentId: string | null;
}

export const IMPORT_BATCH_STATUSES = ['processing', 'ready_for_review', 'confirmed', 'cancelled', 'failed'] as const;

export type ImportBatchStatus = (typeof IMPORT_BATCH_STATUSES)[number];

export const IMPORT_BATCH_STATUS_LABELS: Record<ImportBatchStatus, string> = {
  processing: 'Processando',
  ready_for_review: 'Em revisão',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
  failed: 'Falhou',
};

export const IMPORT_BATCH_ITEM_ACTIONS = ['import', 'ignore', 'link'] as const;

export type ImportBatchItemAction = (typeof IMPORT_BATCH_ITEM_ACTIONS)[number];

export const IMPORT_BATCH_ITEM_ACTION_LABELS: Record<ImportBatchItemAction, string> = {
  import: 'Importar',
  ignore: 'Ignorar',
  link: 'Vincular a existente',
};

export const IMPORT_BATCH_ITEM_TYPES = ['income', 'expense'] as const;

export type ImportBatchItemType = (typeof IMPORT_BATCH_ITEM_TYPES)[number];

export interface DuplicateCandidateTransactionDto {
  id: string;
  type: ImportBatchItemType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
}

export interface ImportBatchItemDto {
  id: string;
  importBatchId: string;
  lineOrder: number;
  type: ImportBatchItemType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  categoryId: string | null;
  possibleDuplicate: boolean;
  candidateTransactionId: string | null;
  candidateTransaction: DuplicateCandidateTransactionDto | null;
  action: ImportBatchItemAction;
  linkedTransactionId: string | null;
  createdTransactionId: string | null;
}

export interface ImportBatchSummaryDto {
  id: string;
  importedDocumentId: string;
  documentFilename: string;
  documentType: ImportedDocumentType;
  documentDeletedAt: string | null;
  status: ImportBatchStatus;
  isDuplicateDocument: boolean;
  duplicateOfDocumentId: string | null;
  defaultFinancialAccountId: string | null;
  defaultCreditCardId: string | null;
  errorMessage: string | null;
  warnings: string[];
  totalItemsCount: number;
  possibleDuplicatesCount: number;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ImportBatchDetailDto {
  batch: ImportBatchSummaryDto;
  items: ImportBatchItemDto[];
}

export interface ConfirmImportBatchResponse {
  batch: ImportBatchSummaryDto;
  importedCount: number;
  linkedCount: number;
  ignoredCount: number;
  alreadyConfirmed: boolean;
}

export const SPLIT_RULES = ['equal', 'fixed_amount', 'percentage'] as const;
export type SplitRule = (typeof SPLIT_RULES)[number];

export const SPLIT_RULE_LABELS: Record<SplitRule, string> = {
  equal: 'Igualitária',
  fixed_amount: 'Valor fixo',
  percentage: 'Percentual',
};

export const PARTICIPANT_ROLES = ['owner', 'editor', 'viewer'] as const;
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number];

export const INVITABLE_PARTICIPANT_ROLES = ['editor', 'viewer'] as const;
export type InvitableParticipantRole = (typeof INVITABLE_PARTICIPANT_ROLES)[number];

export const PARTICIPANT_ROLE_LABELS: Record<ParticipantRole, string> = {
  owner: 'Proprietário',
  editor: 'Editor',
  viewer: 'Visualizador',
};

export const VISIBILITY_SCOPES = ['full', 'restricted'] as const;
export type VisibilityScope = (typeof VISIBILITY_SCOPES)[number];

export const VISIBILITY_SCOPE_LABELS: Record<VisibilityScope, string> = {
  full: 'Completa',
  restricted: 'Restrita à própria cota',
};

export const INVITATION_STATUSES = ['accepted', 'pending', 'declined', 'pending_reconfirmation'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
  accepted: 'Aceito',
  pending: 'Pendente',
  declined: 'Recusado',
  pending_reconfirmation: 'Aguardando reconfirmação',
};

export type ShareableTransactionType = 'income' | 'expense';

export const AUDIT_ACTIONS = [
  'transaction_shared',
  'share_accepted',
  'share_declined',
  'shared_updated',
  'share_reconfirmed',
  'participant_removed',
  'shared_cancelled',
  'refund_applied',
  'imported_transaction_created',
  'imported_transaction_updated',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  transaction_shared: 'Transação compartilhada',
  share_accepted: 'Convite aceito',
  share_declined: 'Convite recusado',
  shared_updated: 'Transação compartilhada alterada',
  share_reconfirmed: 'Alteração reconfirmada',
  participant_removed: 'Participante removido',
  shared_cancelled: 'Transação compartilhada cancelada',
  refund_applied: 'Estorno proporcional aplicado',
  imported_transaction_created: 'Transação importada de PDF',
  imported_transaction_updated: 'Transação importada alterada',
};

export interface AuditFieldDiffDto<T = string | number | null> {
  before: T;
  after: T;
}

export interface AuditShareDiffDto {
  shareId: string;
  displayName: string;
  role: ParticipantRole;
  visibilityScope: VisibilityScope;
  shareAmountCentsBefore: number | null;
  shareAmountCentsAfter: number | null;
  sharePercentageBpsBefore?: number | null;
  sharePercentageBpsAfter?: number | null;
  statusBefore?: InvitationStatus | 'removed' | null;
  statusAfter?: InvitationStatus | 'removed' | null;
}

export interface SharedAuditChangesDto {
  description?: AuditFieldDiffDto<string>;
  occurredOn?: AuditFieldDiffDto<string>;
  totalAmountCents?: AuditFieldDiffDto<number>;
  splitRule?: AuditFieldDiffDto<SplitRule>;
  shares?: AuditShareDiffDto[];
  removedParticipant?: {
    shareId: string;
    displayName: string;
    shareAmountCentsBefore: number;
  };
  cancelled?: {
    before: boolean;
    after: boolean;
    reason?: string | null;
  };
  ownerPrivate?: {
    categoryId?: AuditFieldDiffDto<string | null>;
    financialAccountId?: AuditFieldDiffDto<string | null>;
    statementId?: AuditFieldDiffDto<string | null>;
    importedDocumentId?: AuditFieldDiffDto<string | null>;
    privateNotesChanged?: boolean;
  };
}

export interface SharedAuditEntryDto {
  id: string;
  action: AuditAction;
  actorDisplayName: string;
  changes: SharedAuditChangesDto;
  createdAt: string;
}

export interface MyShareDto {
  id: string;
  shareAmountCents: number;
  confirmedShareAmountCents: number | null;
  refundedShareAmountCents?: number;
  netShareAmountCents?: number;
  sharePercentageBps?: number | null;
  invitationStatus: InvitationStatus;
  needsReconfirmation: boolean;
  categoryId: string | null;
  privateNotes: string | null;
}

export interface SharedParticipantSummaryDto {
  shareId: string;
  /**
   * Anti-enumeration: for pending/declined invites visible to the Owner, shows invitedEmail;
   * for accepted participants, shows participant name. Never reveals whether an unaccepted e-mail has an account.
   */
  displayName: string;
  invitedEmail?: string;
  role: ParticipantRole;
  visibilityScope: VisibilityScope;
  invitationStatus: InvitationStatus;
  shareAmountCents: number;
  confirmedShareAmountCents: number | null;
  refundedShareAmountCents?: number;
  sharePercentageBps: number | null;
}

export interface SharedTransactionOwnerPrivateDto {
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  importedDocumentId: string | null;
  categoryId: string | null;
  privateNotes: string | null;
}

export interface SharedTransactionOwnerViewDto {
  id: string;
  type: ShareableTransactionType;
  description: string;
  occurredOn: string;
  currencyCode: string;
  totalAmountCents: number;
  splitRule: SplitRule;
  sharedBy: { id: string | null; name: string };
  viewerRole: 'owner';
  visibilityScope: 'full';
  myShare: MyShareDto;
  ownerPrivate: SharedTransactionOwnerPrivateDto;
  participants: SharedParticipantSummaryDto[];
  cancelledAt: string | null;
  cancellationReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedTransactionFullParticipantViewDto {
  id: string;
  type: ShareableTransactionType;
  description: string;
  occurredOn: string;
  currencyCode: string;
  totalAmountCents: number;
  splitRule: SplitRule;
  sharedBy: { id: string | null; name: string };
  viewerRole: 'editor' | 'viewer';
  visibilityScope: 'full';
  myShare: MyShareDto;
  participants: SharedParticipantSummaryDto[];
  cancelledAt: string | null;
  cancellationReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedTransactionRestrictedViewerDto {
  id: string;
  type: ShareableTransactionType;
  description: string;
  occurredOn: string;
  currencyCode: string;
  sharedBy: { id: string | null; name: string };
  viewerRole: 'viewer';
  visibilityScope: 'restricted';
  myShare: Omit<MyShareDto, 'sharePercentageBps'>;
  cancelledAt: string | null;
  cancellationReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type SharedTransactionViewDto =
  SharedTransactionOwnerViewDto | SharedTransactionFullParticipantViewDto | SharedTransactionRestrictedViewerDto;

export interface ShareInvitationFullDto {
  shareId: string;
  transactionId: string;
  type: ShareableTransactionType;
  description: string;
  occurredOn: string;
  currencyCode: string;
  sharedBy: { id: string | null; name: string };
  role: InvitableParticipantRole;
  visibilityScope: 'full';
  invitationStatus: 'pending';
  myShareAmountCents: number;
  totalAmountCents: number;
  splitRule: SplitRule;
  participants: SharedParticipantSummaryDto[];
  createdAt: string;
}

export interface ShareInvitationRestrictedDto {
  shareId: string;
  transactionId: string;
  type: ShareableTransactionType;
  description: string;
  occurredOn: string;
  currencyCode: string;
  sharedBy: { id: string | null; name: string };
  role: 'viewer';
  visibilityScope: 'restricted';
  invitationStatus: 'pending';
  myShareAmountCents: number;
  createdAt: string;
}

export type ShareInvitationDto = ShareInvitationFullDto | ShareInvitationRestrictedDto;

export interface YearMonth {
  year: number;
  month: number;
}

export type ServiceStatus = 'ok' | 'degraded';
export type DependencyStatus = 'up' | 'down';

export interface HealthResponse {
  status: ServiceStatus;
  service: 'bianchi-finance-api';
  timestamp: string;
  dependencies: {
    database: DependencyStatus;
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  csrfToken: string;
}

export interface AuthConfigResponse {
  registrationEnabled: boolean;
  emailDeliveryConfigured: boolean;
}

export interface AuthMessageResponse {
  message: string;
}

export interface RegisterAccountResponse {
  message: string;
  requiresEmailVerification: true;
}

export const FINANCIAL_ACCOUNT_TYPES = ['checking', 'savings', 'cash', 'digital_wallet'] as const;

export type FinancialAccountType = (typeof FINANCIAL_ACCOUNT_TYPES)[number];

export const FINANCIAL_ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Dinheiro',
  digital_wallet: 'Carteira digital',
};

export const BANK_CODES = [
  'nubank',
  'itau',
  'bradesco',
  'bb',
  'santander',
  'caixa',
  'inter',
  'btg',
  'c6',
  'cash',
  'other',
] as const;

export type BankCode = (typeof BANK_CODES)[number];

export const BANK_LABELS: Record<BankCode, string> = {
  nubank: 'Nubank',
  itau: 'Itaú Unibanco',
  bradesco: 'Bradesco',
  bb: 'Banco do Brasil',
  santander: 'Santander',
  caixa: 'Caixa Econômica',
  inter: 'Banco Inter',
  btg: 'BTG Pactual',
  c6: 'C6 Bank',
  cash: 'Dinheiro em espécie',
  other: 'Outro banco / instituição',
};

export const CARD_BRANDS = ['mastercard', 'visa', 'elo', 'amex', 'hipercard', 'other'] as const;

export type CardBrand = (typeof CARD_BRANDS)[number];

export const CARD_BRAND_LABELS: Record<CardBrand, string> = {
  mastercard: 'Mastercard',
  visa: 'Visa',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
  other: 'Outra bandeira',
};

export interface FinancialAccountDto {
  id: string;
  name: string;
  type: FinancialAccountType;
  bankCode: BankCode;
  branchNumber: string | null;
  accountNumber: string | null;
  accountDigit: string | null;
  initialBalanceCents: number;
  currentBalanceCents: number;
  currencyCode: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditCardDto {
  id: string;
  name: string;
  brand: CardBrand;
  closingDay: number;
  dueDay: number;
  currencyCode: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StatementStatus = 'open' | 'closed' | 'paid';

export interface StatementDto {
  id: string;
  creditCardId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  status: StatementStatus;
  totalExpensesCents: number;
  refundCreditsCents?: number;
  paidAmountCents: number;
  remainingBalanceCents: number;
  createdAt: string;
}

export interface CategoryDto {
  id: string;
  name: string;
  isDefault: boolean;
  transactionCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const TRANSACTION_TYPES = ['income', 'expense', 'transfer', 'statement_payment'] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const UNCATEGORIZED_CATEGORY_FILTER = 'uncategorized' as const;
export type CategoryFilter = typeof UNCATEGORIZED_CATEGORY_FILTER | (string & {});

export const EXPENSE_ADJUSTMENT_KINDS = ['refund', 'reimbursement'] as const;
export type ExpenseAdjustmentKind = (typeof EXPENSE_ADJUSTMENT_KINDS)[number];

export const EXPENSE_ADJUSTMENT_KIND_LABELS: Record<ExpenseAdjustmentKind, string> = {
  refund: 'Estorno',
  reimbursement: 'Reembolso',
};

export interface ExpenseAdjustmentDto {
  id: string;
  originalTransactionId: string;
  kind: ExpenseAdjustmentKind;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  createdAt: string;
}

export interface TransactionDto {
  id: string;
  type: TransactionType;
  description: string;
  amountCents: number;
  refundedAmountCents?: number;
  reimbursedAmountCents?: number;
  netAmountCents?: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
  installmentPurchaseId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  importedDocumentId: string | null;
  splitRule: SplitRule | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface InstallmentPurchaseDto {
  id: string;
  creditCardId: string;
  categoryId: string | null;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  currencyCode: string;
  purchaseDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstallmentItemDto {
  transactionId: string;
  installmentNumber: number;
  totalInstallments: number;
  amountCents: number;
  occurredOn: string;
  statementId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  statementStatus: StatementStatus;
}

export interface InstallmentPurchaseDetailResponse {
  installmentPurchase: InstallmentPurchaseDto;
  installments: InstallmentItemDto[];
}

export interface DashboardAccountBalanceDto {
  id: string;
  name: string;
  type: FinancialAccountType;
  bankCode: BankCode;
  initialBalanceCents: number;
  currentBalanceCents: number;
  currencyCode: string;
}

export interface DashboardMonthlySummaryDto {
  totalIncomeCents: number;
  totalExpenseCents: number;
  netBalanceCents: number;
}

export interface DashboardCategoryExpenseDto {
  categoryId: string | null;
  categoryName: string;
  totalExpenseCents: number;
  transactionCount: number;
}

export interface ParticipantBalanceDto {
  counterpartyUserId: string;
  counterpartyName: string;
  /** Positive = counterparty owes actor (receivable); Negative = actor owes counterparty (payable). */
  netBalanceCents: number;
}

export const SETTLEMENT_DIRECTIONS = ['pay', 'receive'] as const;
export type SettlementDirection = (typeof SETTLEMENT_DIRECTIONS)[number];

export interface SettlementDto {
  id: string;
  direction: SettlementDirection;
  counterpartyUserId: string | null;
  counterpartyName: string;
  transactionId: string | null;
  amountCents: number;
  currencyCode: string;
  /** Strictly projected for the authenticated actor; never reveals the other party's account (SEC-03/SEC-04). */
  myFinancialAccountId: string | null;
  settledOn: string;
  notes: string | null;
  createdAt: string;
}

export interface SharedBalancesResponse {
  totalReceivableCents: number;
  totalPayableCents: number;
  balances: ParticipantBalanceDto[];
  settlements: SettlementDto[];
}

export interface DashboardStatementSummaryDto {
  statementId: string;
  creditCardId: string;
  creditCardName: string;
  creditCardBrand: CardBrand;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  status: StatementStatus;
  totalExpensesCents: number;
  refundCreditsCents?: number;
  paidAmountCents: number;
  remainingBalanceCents: number;
}

export interface DashboardResponse {
  referenceYear: number;
  referenceMonth: number;
  currencyCode: string;
  consolidatedBalanceCents: number;
  accounts: DashboardAccountBalanceDto[];
  monthlySummary: DashboardMonthlySummaryDto;
  expensesByCategory: DashboardCategoryExpenseDto[];
  statements: DashboardStatementSummaryDto[];
  totalStatementsExpensesCents: number;
  totalStatementsRemainingCents: number;
  participantBalances: ParticipantBalanceDto[];
  totalReceivableCents: number;
  totalPayableCents: number;
}

export interface TransactionSummaryDto {
  totalIncomeCents: number;
  totalExpenseCents: number;
  netBalanceCents: number;
  totalTransfersCents: number;
  totalStatementPaymentsCents: number;
}

export interface PaginationDto {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface TransactionListResponse {
  transactions: TransactionDto[];
  pagination: PaginationDto;
  summary: TransactionSummaryDto;
}

export const DEFAULT_CATEGORY_NAMES = [
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Salário',
  'Outras receitas',
] as const;

export function formatCentsBrl(cents: number): string {
  return new Intl.NumberFormat(DEFAULT_LOCALE, {
    style: 'currency',
    currency: DEFAULT_CURRENCY_CODE,
  }).format(cents / 100);
}

/**
 * Masks raw typed input as Brazilian BRL currency with thousands separator (e.g. "250000" -> "R$ 2.500,00").
 */
export function maskBrlCurrencyInput(rawValue: string): { formatted: string; cents: number } {
  const isNegative = rawValue.includes('-');
  const digitsOnly = rawValue.replace(/\D/g, '');
  const numericCents = digitsOnly ? Number(digitsOnly) : 0;
  const safeCents = Number.isSafeInteger(numericCents) ? numericCents : 0;
  const signedCents = isNegative && safeCents > 0 ? -safeCents : safeCents;

  return {
    formatted: formatCentsBrl(signedCents),
    cents: signedCents,
  };
}

/**
 * Parses a pt-BR or decimal currency string (e.g. "1.234,56", "1234.56", "-50,00")
 * into integer cents without floating-point drift. Returns null if invalid.
 */
export function parseBrlInputToCents(raw: string): number | null {
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;

  const isNegative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) return null;

  let normalized = unsigned;
  if (unsigned.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(unsigned)) {
      return null;
    }
    normalized = unsigned.replace(/\./g, '').replace(',', '.');
  } else if (!/^\d+(\.\d{1,2})?$/.test(unsigned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = normalized.split('.');
  if (!wholePart) return null;

  const paddedFrac = fracPart.padEnd(2, '0');
  const cents = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(cents)) return null;

  return isNegative ? -cents : cents;
}

const BRT_ISO_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: DEFAULT_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns today's calendar date (YYYY-MM-DD) in Brazil time (America/Sao_Paulo).
 */
export function getTodayIsoBrt(now: Date = new Date()): string {
  return BRT_ISO_DATE_FORMATTER.format(now);
}

/**
 * Shifts a calendar YearMonth by `delta` months (positive or negative).
 */
export function shiftYearMonth(period: YearMonth, delta: number): YearMonth {
  const zeroBased = period.year * 12 + (period.month - 1) + delta;
  const year = Math.floor(zeroBased / 12);
  const month = (((zeroBased % 12) + 12) % 12) + 1;
  return { year, month };
}

/**
 * Formats a file size in bytes into a human-readable pt-BR label (B, KB, MB).
 */
export function formatFileSizeBr(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0) return '0 B';
  if (sizeBytes < 1024) return `${Math.round(sizeBytes)} B`;
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toLocaleString(DEFAULT_LOCALE, { maximumFractionDigits: 1 })} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toLocaleString(DEFAULT_LOCALE, { maximumFractionDigits: 2 })} MB`;
}

/**
 * Validates that a string is a real ISO calendar date ("YYYY-MM-DD") between 2000 and 2100.
 */
export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * Formats an ISO calendar date ("YYYY-MM-DD") to pt-BR ("DD/MM/YYYY").
 */
export function formatIsoDateBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Splits a total integer amount in cents across N installments deterministically,
 * allocating any remainder cents to the first installment so the sum equals totalAmountCents exactly.
 */
export function splitInstallmentCents(totalAmountCents: number, totalInstallments: number): number[] {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new RangeError('Total amount must be a positive safe integer in cents.');
  }
  if (
    !Number.isInteger(totalInstallments) ||
    totalInstallments < MIN_INSTALLMENTS ||
    totalInstallments > MAX_INSTALLMENTS
  ) {
    throw new RangeError(`Total installments must be an integer between ${MIN_INSTALLMENTS} and ${MAX_INSTALLMENTS}.`);
  }
  if (totalAmountCents < totalInstallments) {
    throw new RangeError('Total amount in cents must be at least 1 cent per installment.');
  }

  const baseCents = Math.floor(totalAmountCents / totalInstallments);
  const remainderCents = totalAmountCents % totalInstallments;

  return Array.from({ length: totalInstallments }, (_, index) =>
    index === 0 ? baseCents + remainderCents : baseCents,
  );
}

/**
 * Splits a positive integer amount in cents equally across `participantCount` participants (>= 2).
 * Remainder cents go to `remainderRecipientIndex` (default 0 = Owner) so the sum equals totalAmountCents exactly.
 */
export function calculateEqualSplitCents(
  totalAmountCents: number,
  participantCount: number,
  remainderRecipientIndex: number = 0,
): number[] {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new RangeError('Total amount must be a positive safe integer in cents.');
  }
  if (!Number.isInteger(participantCount) || participantCount < 2) {
    throw new RangeError('Participant count must be an integer of at least 2.');
  }
  if (totalAmountCents < participantCount) {
    throw new RangeError('Total amount in cents must be at least 1 cent per participant.');
  }
  if (
    !Number.isInteger(remainderRecipientIndex) ||
    remainderRecipientIndex < 0 ||
    remainderRecipientIndex >= participantCount
  ) {
    throw new RangeError('Remainder recipient index is out of bounds.');
  }

  const base = Math.floor(totalAmountCents / participantCount);
  const remainder = totalAmountCents % participantCount;

  return Array.from({ length: participantCount }, (_, index) =>
    index === remainderRecipientIndex ? base + remainder : base,
  );
}

/**
 * Splits a positive integer amount in cents according to basis-point percentages (sum = 10000 = 100.00%).
 * Remainder cents go to `remainderRecipientIndex` (default 0 = Owner) so the sum equals totalAmountCents exactly.
 */
export function calculatePercentageSplitCents(
  totalAmountCents: number,
  percentagesBps: readonly number[],
  remainderRecipientIndex: number = 0,
): number[] {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new RangeError('Total amount must be a positive safe integer in cents.');
  }
  if (percentagesBps.length < 2) {
    throw new RangeError('At least 2 participants are required for percentage split.');
  }
  if (
    !Number.isInteger(remainderRecipientIndex) ||
    remainderRecipientIndex < 0 ||
    remainderRecipientIndex >= percentagesBps.length
  ) {
    throw new RangeError('Remainder recipient index is out of bounds.');
  }

  let bpsSum = 0;
  for (const bps of percentagesBps) {
    if (!Number.isInteger(bps) || bps < 1 || bps > 9999) {
      throw new RangeError('Each percentage must be between 0.01% (1 bps) and 99.99% (9999 bps).');
    }
    bpsSum += bps;
  }
  if (bpsSum !== 10000) {
    throw new RangeError('Percentages must sum to exactly 100.00% (10000 bps).');
  }

  const shares = percentagesBps.map((bps) => Math.floor((totalAmountCents * bps) / 10000));
  const allocated = shares.reduce((acc, value) => acc + value, 0);
  const remainder = totalAmountCents - allocated;
  shares[remainderRecipientIndex] = shares[remainderRecipientIndex]! + remainder;

  if (shares.some((cents) => cents <= 0)) {
    throw new RangeError('Every participant share must be at least 1 cent.');
  }

  return shares;
}

/**
 * Formats integer cents into a plain pt-BR decimal string for editable inputs (e.g., 12345 -> "123,45").
 */
export function formatCentsForInput(cents: number): string {
  if (!Number.isSafeInteger(cents)) return '0,00';
  return (cents / 100).toFixed(2).replace('.', ',');
}

/**
 * Parses a pt-BR or decimal percentage string ("50", "33,33", "12.5%") into integer basis points (1..9999).
 * Returns null if invalid or outside 0.01%..99.99%.
 */
export function parsePercentToBps(raw: string): number | null {
  const cleaned = raw.replace(/%/g, '').replace(/\s+/g, '').replace(',', '.').trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isInteger(bps) && bps >= 1 && bps <= 9999 ? bps : null;
}

/**
 * Validates that every share is a positive integer in cents and their exact sum equals totalAmountCents.
 */
export function validateExactSplitSum(totalAmountCents: number, shareAmountsCents: readonly number[]): boolean {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) return false;
  if (shareAmountsCents.length < 2) return false;
  let sum = 0;
  for (const share of shareAmountsCents) {
    if (!Number.isSafeInteger(share) || share <= 0) return false;
    sum += share;
  }
  return sum === totalAmountCents;
}

/**
 * Proportionally allocates a refund amount (in integer cents) across participant remaining net shares
 * using largest-remainder integer arithmetic (Hamilton method) with BigInt precision so the sum of
 * allocated refund cents ALWAYS equals `refundAmountCents` exactly and never exceeds any participant's
 * remaining net share. Ties break in favor of `remainderPriorityIndex` (default 0 = Owner), then index order.
 */
export function calculateProportionalRefundCents(
  refundAmountCents: number,
  remainingNetSharesCents: readonly number[],
  remainderPriorityIndex: number = 0,
): number[] {
  if (!Number.isSafeInteger(refundAmountCents) || refundAmountCents <= 0) {
    throw new RangeError('Refund amount must be a positive safe integer in cents.');
  }
  if (remainingNetSharesCents.length === 0) {
    throw new RangeError('At least one share is required for proportional refund allocation.');
  }

  let totalRemaining = 0;
  for (const share of remainingNetSharesCents) {
    if (!Number.isSafeInteger(share) || share < 0) {
      throw new RangeError('Each remaining share must be a non-negative safe integer in cents.');
    }
    totalRemaining += share;
    if (!Number.isSafeInteger(totalRemaining)) {
      throw new RangeError('Total remaining share amount exceeds safe integer range.');
    }
  }

  if (totalRemaining <= 0 || refundAmountCents > totalRemaining) {
    throw new RangeError('Refund amount cannot exceed the total remaining share amount.');
  }

  if (refundAmountCents === totalRemaining) {
    return [...remainingNetSharesCents];
  }

  const refundBig = BigInt(refundAmountCents);
  const totalBig = BigInt(totalRemaining);

  const floors: number[] = [];
  const remainders: Array<{ index: number; remainder: bigint; headroom: number }> = [];
  let floorSum = 0;

  for (let i = 0; i < remainingNetSharesCents.length; i += 1) {
    const share = remainingNetSharesCents[i]!;
    const numerator = refundBig * BigInt(share);
    const floorVal = Number(numerator / totalBig);
    const rem = numerator % totalBig;
    floors.push(floorVal);
    floorSum += floorVal;
    remainders.push({
      index: i,
      remainder: rem,
      headroom: share - floorVal,
    });
  }

  let leftToDistribute = refundAmountCents - floorSum;
  remainders.sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return a.remainder > b.remainder ? -1 : 1;
    }
    if (a.index === remainderPriorityIndex && b.index !== remainderPriorityIndex) return -1;
    if (b.index === remainderPriorityIndex && a.index !== remainderPriorityIndex) return 1;
    return a.index - b.index;
  });

  const allocations = [...floors];
  for (const item of remainders) {
    if (leftToDistribute <= 0) break;
    if (item.headroom > 0) {
      allocations[item.index] = allocations[item.index]! + 1;
      leftToDistribute -= 1;
    }
  }

  return allocations;
}
