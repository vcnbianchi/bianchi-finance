import type { SplitRule } from './common.js';
import type { BankCode, FinancialAccountType } from './contracts/accounts.js';
import type { CardBrand } from './contracts/cards.js';
import type { ExpenseAdjustmentKind } from './contracts/expense-adjustments.js';
import type { ImportBatchItemAction, ImportBatchStatus } from './contracts/import-batches.js';
import type { ImportedDocumentType } from './contracts/imported-documents.js';
import type {
  AuditAction,
  InvitationStatus,
  ParticipantRole,
  VisibilityScope,
} from './contracts/transaction-shares.js';

export const IMPORTED_DOCUMENT_TYPE_LABELS: Record<ImportedDocumentType, string> = {
  statement: 'Fatura de cartão',
  bank_extract: 'Extrato bancário',
  receipt: 'Cupom / comprovante fiscal',
};

export const IMPORT_BATCH_STATUS_LABELS: Record<ImportBatchStatus, string> = {
  processing: 'Processando',
  ready_for_review: 'Em revisão',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
  failed: 'Falhou',
};

export const IMPORT_BATCH_ITEM_ACTION_LABELS: Record<ImportBatchItemAction, string> = {
  import: 'Importar',
  ignore: 'Ignorar',
  link: 'Vincular a existente',
};

export const SPLIT_RULE_LABELS: Record<SplitRule, string> = {
  equal: 'Igualitária',
  fixed_amount: 'Valor fixo',
  percentage: 'Percentual',
};

export const PARTICIPANT_ROLE_LABELS: Record<ParticipantRole, string> = {
  owner: 'Proprietário',
  editor: 'Editor',
  viewer: 'Visualizador',
};

export const VISIBILITY_SCOPE_LABELS: Record<VisibilityScope, string> = {
  full: 'Completa',
  restricted: 'Restrita à própria cota',
};

export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
  accepted: 'Aceito',
  pending: 'Pendente',
  declined: 'Recusado',
  pending_reconfirmation: 'Aguardando reconfirmação',
};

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

export const FINANCIAL_ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Dinheiro',
  digital_wallet: 'Carteira digital',
};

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

export const CARD_BRAND_LABELS: Record<CardBrand, string> = {
  mastercard: 'Mastercard',
  visa: 'Visa',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
  other: 'Outra bandeira',
};

export const EXPENSE_ADJUSTMENT_KIND_LABELS: Record<ExpenseAdjustmentKind, string> = {
  refund: 'Estorno',
  reimbursement: 'Reembolso',
};
