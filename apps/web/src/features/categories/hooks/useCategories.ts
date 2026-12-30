import type { CreateCategoryBodyInput, DeleteCategoryQueryDto, UpdateCategoryBodyInput } from '@bianchi-finance/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateAfterCategoryMutation, queryKeys } from '../../../shared/api/index.js';
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  listCategories,
  renameCategory,
  unarchiveCategory,
} from '../api/categoriesApi.js';

export function useCategoriesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.categories.all,
    queryFn: ({ signal }) => listCategories(signal),
    enabled,
  });
}

export function useCreateCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCategoryBodyInput) => createCategory(payload),
    onSuccess: async () => {
      await invalidateAfterCategoryMutation(queryClient);
    },
  });
}

export function useRenameCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCategoryBodyInput }) => renameCategory(id, payload),
    onSuccess: async () => {
      await invalidateAfterCategoryMutation(queryClient);
    },
  });
}

export function useArchiveCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => archiveCategory(id),
    onSuccess: async () => {
      await invalidateAfterCategoryMutation(queryClient);
    },
  });
}

export function useUnarchiveCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unarchiveCategory(id),
    onSuccess: async () => {
      await invalidateAfterCategoryMutation(queryClient);
    },
  });
}

export function useDeleteCategoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, options }: { id: string; options?: DeleteCategoryQueryDto }) => deleteCategory(id, options),
    onSuccess: async () => {
      await invalidateAfterCategoryMutation(queryClient);
    },
  });
}
