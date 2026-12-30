import {
  accountListResponseSchema,
  accountResponseSchema,
  type CreateAccountBodyInput,
  type FinancialAccountDto,
  type UpdateAccountBodyInput,
} from '@bianchi-finance/shared';
import { requestJson } from '../../../shared/api/index.js';

export async function listFinancialAccounts(signal?: AbortSignal): Promise<FinancialAccountDto[]> {
  const data = await requestJson('/accounts', accountListResponseSchema, { signal });
  return data.accounts;
}

export async function createFinancialAccount(payload: CreateAccountBodyInput): Promise<FinancialAccountDto> {
  const data = await requestJson('/accounts', accountResponseSchema, {
    method: 'POST',
    body: payload,
  });
  return data.account;
}

export async function updateFinancialAccount(
  id: string,
  payload: UpdateAccountBodyInput,
): Promise<FinancialAccountDto> {
  const data = await requestJson(`/accounts/${id}`, accountResponseSchema, {
    method: 'PATCH',
    body: payload,
  });
  return data.account;
}

export async function archiveFinancialAccount(id: string): Promise<FinancialAccountDto> {
  const data = await requestJson(`/accounts/${id}/archive`, accountResponseSchema, {
    method: 'POST',
  });
  return data.account;
}

export async function unarchiveFinancialAccount(id: string): Promise<FinancialAccountDto> {
  const data = await requestJson(`/accounts/${id}/unarchive`, accountResponseSchema, {
    method: 'POST',
  });
  return data.account;
}
