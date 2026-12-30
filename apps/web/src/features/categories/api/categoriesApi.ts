import {
  categoryListResponseSchema,
  categoryResponseSchema,
  type CategoryDto,
  type CreateCategoryBodyInput,
  type DeleteCategoryQueryDto,
  type DeleteCategoryQueryInput,
  type UpdateCategoryBodyInput,
} from '@bianchi-finance/shared';
import { requestJson, requestVoid } from '../../../shared/api/index.js';

export async function listCategories(signal?: AbortSignal): Promise<CategoryDto[]> {
  const data = await requestJson('/categories', categoryListResponseSchema, { signal });
  return data.categories;
}

export async function createCategory(payload: CreateCategoryBodyInput): Promise<CategoryDto> {
  const data = await requestJson('/categories', categoryResponseSchema, {
    method: 'POST',
    body: payload,
  });
  return data.category;
}

export async function renameCategory(id: string, payload: UpdateCategoryBodyInput): Promise<CategoryDto> {
  const data = await requestJson(`/categories/${id}`, categoryResponseSchema, {
    method: 'PATCH',
    body: payload,
  });
  return data.category;
}

export async function archiveCategory(id: string): Promise<CategoryDto> {
  const data = await requestJson(`/categories/${id}/archive`, categoryResponseSchema, {
    method: 'POST',
  });
  return data.category;
}

export async function unarchiveCategory(id: string): Promise<CategoryDto> {
  const data = await requestJson(`/categories/${id}/unarchive`, categoryResponseSchema, {
    method: 'POST',
  });
  return data.category;
}

export async function deleteCategory(id: string, options?: DeleteCategoryQueryDto): Promise<void> {
  const queryParams: DeleteCategoryQueryInput = {};
  if (options?.replacementCategoryId) {
    queryParams.replacementCategoryId = options.replacementCategoryId;
  } else if (options?.uncategorize) {
    queryParams.uncategorize = 'true';
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) params.set(key, value);
  }
  const query = params.toString() ? `?${params.toString()}` : '';
  await requestVoid(`/categories/${id}${query}`, { method: 'DELETE' });
}
