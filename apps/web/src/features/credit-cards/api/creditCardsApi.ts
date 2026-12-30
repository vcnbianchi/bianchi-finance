import {
  cardListResponseSchema,
  cardResponseSchema,
  statementListResponseSchema,
  transactionListResponseSchema,
  type CreateCardBodyInput,
  type CreditCardDto,
  type StatementDto,
  type TransactionListResponse,
  type UpdateCardBodyInput,
} from '@bianchi-finance/shared';
import { requestJson } from '../../../shared/api/index.js';

export const STATEMENT_TRANSACTIONS_PAGE_SIZE = 100;

export async function listCreditCards(signal?: AbortSignal): Promise<CreditCardDto[]> {
  const data = await requestJson('/cards', cardListResponseSchema, { signal });
  return data.creditCards;
}

export async function createCreditCard(payload: CreateCardBodyInput): Promise<CreditCardDto> {
  const data = await requestJson('/cards', cardResponseSchema, {
    method: 'POST',
    body: payload,
  });
  return data.creditCard;
}

export async function updateCreditCard(id: string, payload: UpdateCardBodyInput): Promise<CreditCardDto> {
  const data = await requestJson(`/cards/${id}`, cardResponseSchema, {
    method: 'PATCH',
    body: payload,
  });
  return data.creditCard;
}

export async function archiveCreditCard(id: string): Promise<CreditCardDto> {
  const data = await requestJson(`/cards/${id}/archive`, cardResponseSchema, {
    method: 'POST',
  });
  return data.creditCard;
}

export async function unarchiveCreditCard(id: string): Promise<CreditCardDto> {
  const data = await requestJson(`/cards/${id}/unarchive`, cardResponseSchema, {
    method: 'POST',
  });
  return data.creditCard;
}

export async function listCardStatements(creditCardId: string, signal?: AbortSignal): Promise<StatementDto[]> {
  const data = await requestJson(`/cards/${creditCardId}/statements`, statementListResponseSchema, { signal });
  return data.statements;
}

export async function listStatementTransactions(
  creditCardId: string,
  statementId: string,
  signal?: AbortSignal,
): Promise<TransactionListResponse> {
  const params = new URLSearchParams({
    creditCardId,
    statementId,
    pageSize: String(STATEMENT_TRANSACTIONS_PAGE_SIZE),
  });
  return requestJson(`/transactions?${params.toString()}`, transactionListResponseSchema, { signal });
}
