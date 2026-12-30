import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_TIMEZONE,
  TRANSACTION_TYPES,
  formatMoneyCents,
  getTodayIsoDate,
  splitInstallmentCents,
  type CreateInstallmentPurchaseBodyInput,
  type CreditCardDto,
  type FinancialAccountDto,
  type StatementDto,
  type TransactionDto,
} from '@bianchi-finance/shared';
import { z } from 'zod';
import { selectCurrentOpenStatement, validateInstallmentInputs } from '../../../shared/model/financeMetadata.js';
import type { TransactionWritePayload } from '../api/transactionsApi.js';

export const transactionFormSchema = z.object({
  type: z.enum(TRANSACTION_TYPES),
  expenseSource: z.enum(['account', 'card']),
  cardPaymentMode: z.enum(['single', 'installment']),
  installmentsInput: z.string(),
  description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200),
  amountCents: z.number().int().min(1, 'Informe um valor maior que R$ 0,00.'),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data da transação.'),
  financialAccountId: z.string(),
  destinationAccountId: z.string(),
  creditCardId: z.string(),
  statementId: z.string(),
  categoryId: z.string(),
});

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;

export function createInitialTransactionFormValues(params: {
  editingTx: TransactionDto | null;
  activeAccounts: readonly FinancialAccountDto[];
  activeCards: readonly CreditCardDto[];
  statementsByCard: Record<string, StatementDto[]>;
  timeZone?: string;
}): TransactionFormValues {
  const { editingTx, activeAccounts, activeCards, statementsByCard, timeZone = DEFAULT_TIMEZONE } = params;

  if (editingTx) {
    const resolvedCardId = editingTx.creditCardId ?? activeCards[0]?.id ?? '';
    const currentStmt = resolvedCardId ? selectCurrentOpenStatement(statementsByCard[resolvedCardId] ?? []) : null;
    return {
      type: editingTx.type,
      expenseSource: editingTx.type === 'expense' && editingTx.statementId ? 'card' : 'account',
      cardPaymentMode: 'single',
      installmentsInput: '2',
      description: editingTx.description,
      amountCents: editingTx.amountCents,
      occurredOn: editingTx.occurredOn,
      financialAccountId: editingTx.financialAccountId ?? activeAccounts[0]?.id ?? '',
      destinationAccountId: editingTx.destinationFinancialAccountId ?? '',
      creditCardId: resolvedCardId,
      statementId: editingTx.statementId ?? currentStmt?.id ?? '',
      categoryId: editingTx.categoryId ?? '',
    };
  }

  const defaultAccountId = activeAccounts[0]?.id ?? '';
  const secondAccountId = activeAccounts[1]?.id ?? '';
  const defaultCardId = activeCards[0]?.id ?? '';
  const defaultStatement = defaultCardId ? selectCurrentOpenStatement(statementsByCard[defaultCardId] ?? []) : null;

  return {
    type: 'expense',
    expenseSource: defaultAccountId ? 'account' : 'card',
    cardPaymentMode: 'single',
    installmentsInput: '2',
    description: '',
    amountCents: 0,
    occurredOn: getTodayIsoDate(timeZone),
    financialAccountId: defaultAccountId,
    destinationAccountId: secondAccountId,
    creditCardId: defaultCardId,
    statementId: defaultStatement?.id ?? '',
    categoryId: '',
  };
}

export function buildInstallmentPreviewText(
  amountCents: number,
  installmentsCount: number,
  currencyCode: string = DEFAULT_CURRENCY_CODE,
): string {
  const validationError = validateInstallmentInputs(amountCents, installmentsCount);
  if (validationError) return validationError;

  const parts = splitInstallmentCents(amountCents, installmentsCount);
  const first = parts[0]!;
  const regular = parts[1]!;
  if (first === regular) {
    return `${installmentsCount}x de ${formatMoneyCents(regular, currencyCode)} = ${formatMoneyCents(amountCents, currencyCode)}`;
  }
  const remainder = first - regular;
  return `1ª parcela de ${formatMoneyCents(first, currencyCode)} + ${installmentsCount - 1}x de ${formatMoneyCents(regular, currencyCode)} = ${formatMoneyCents(amountCents, currencyCode)} (resto de ${formatMoneyCents(remainder, currencyCode)} na 1ª parcela)`;
}

export function buildInstallmentPurchasePayload(
  values: TransactionFormValues,
): CreateInstallmentPurchaseBodyInput | string {
  if (!values.creditCardId) return 'Selecione o cartão de crédito.';
  const totalInstallments = Number(values.installmentsInput);
  const installmentError = validateInstallmentInputs(values.amountCents, totalInstallments);
  if (installmentError) return installmentError;

  return {
    description: values.description.trim(),
    totalAmountCents: values.amountCents,
    totalInstallments,
    purchaseDate: values.occurredOn,
    creditCardId: values.creditCardId,
    categoryId: values.categoryId || null,
  };
}

export function buildTransactionPayload(values: TransactionFormValues): TransactionWritePayload | string {
  const base = {
    description: values.description.trim(),
    amountCents: values.amountCents,
    occurredOn: values.occurredOn,
  };

  if (values.type === 'income') {
    if (!values.financialAccountId) return 'Selecione a conta financeira da receita.';
    return {
      ...base,
      type: 'income',
      financialAccountId: values.financialAccountId,
      categoryId: values.categoryId || null,
    };
  }

  if (values.type === 'expense') {
    if (values.expenseSource === 'account') {
      if (!values.financialAccountId) return 'Selecione a conta financeira da despesa.';
      return {
        ...base,
        type: 'expense',
        financialAccountId: values.financialAccountId,
        creditCardId: null,
        statementId: null,
        categoryId: values.categoryId || null,
      };
    }
    if (!values.creditCardId) return 'Selecione o cartão de crédito da despesa.';
    return {
      ...base,
      type: 'expense',
      financialAccountId: null,
      creditCardId: values.creditCardId,
      statementId: null,
      categoryId: values.categoryId || null,
    };
  }

  if (values.type === 'transfer') {
    if (!values.financialAccountId || !values.destinationAccountId) {
      return 'Selecione a conta de origem e a conta de destino.';
    }
    if (values.financialAccountId === values.destinationAccountId) {
      return 'A conta de destino deve ser diferente da conta de origem.';
    }
    return {
      ...base,
      type: 'transfer',
      financialAccountId: values.financialAccountId,
      destinationFinancialAccountId: values.destinationAccountId,
      categoryId: null,
    };
  }

  if (!values.financialAccountId || !values.statementId) {
    return 'Selecione a conta pagadora e a fatura.';
  }
  return {
    ...base,
    type: 'statement_payment',
    financialAccountId: values.financialAccountId,
    statementId: values.statementId,
    categoryId: null,
  };
}
