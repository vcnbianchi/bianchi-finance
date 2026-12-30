import { API_ERROR_CODES, type CreateImportBatchBodyInput, type ImportedDocumentType } from '@bianchi-finance/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  invalidateAfterDocumentMutation,
  invalidateAfterImportConfirm,
  queryKeys,
} from '../../../shared/api/index.js';
import {
  cancelImportBatch,
  confirmImportBatch,
  createImportBatch,
  deleteImportedDocument,
  getImportBatchDetail,
  listImportBatches,
  listImportedDocuments,
  updateImportBatchItem,
  uploadImportedDocument,
  type UpdateImportBatchItemInput,
} from '../api/documentsApi.js';

export function useImportedDocumentsQuery() {
  return useQuery({
    queryKey: queryKeys.documents.all,
    queryFn: ({ signal }) => listImportedDocuments(signal),
  });
}

export function useImportBatchesQuery() {
  return useQuery({
    queryKey: queryKeys.importBatches.all,
    queryFn: ({ signal }) => listImportBatches(signal),
    refetchInterval: (query) => (query.state.data?.some((batch) => batch.status === 'processing') ? 1500 : false),
  });
}

export function useImportBatchDetailQuery(batchId: string | null) {
  return useQuery({
    queryKey: queryKeys.importBatches.detail(batchId ?? '__none__'),
    queryFn: ({ signal }) => getImportBatchDetail(batchId!, signal),
    enabled: Boolean(batchId),
    refetchInterval: (query) => (query.state.data?.batch.status === 'processing' ? 1000 : false),
  });
}

export function useUploadDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { file: File; documentType: ImportedDocumentType }) => uploadImportedDocument(input),
    onSuccess: async () => {
      await invalidateAfterDocumentMutation(queryClient);
    },
  });
}

export function useDeleteDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteImportedDocument(id),
    onSuccess: async () => {
      await invalidateAfterDocumentMutation(queryClient);
    },
  });
}

export function useCreateImportBatchMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, options }: { documentId: string; options?: CreateImportBatchBodyInput }) =>
      createImportBatch(documentId, options),
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.importBatches.detail(detail.batch.id), detail);
      await invalidateAfterDocumentMutation(queryClient);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.IMPORT_BATCH_ALREADY_EXISTS)) {
        await invalidateAfterDocumentMutation(queryClient);
      }
    },
  });
}

export function useOpenImportBatchMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => getImportBatchDetail(batchId),
    onSuccess: (detail) => {
      queryClient.setQueryData(queryKeys.importBatches.detail(detail.batch.id), detail);
    },
  });
}

export function useUpdateImportBatchItemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, itemId, patch }: { batchId: string; itemId: string; patch: UpdateImportBatchItemInput }) =>
      updateImportBatchItem(batchId, itemId, patch),
    onSuccess: async () => {
      await invalidateAfterDocumentMutation(queryClient);
    },
  });
}

export function useConfirmImportBatchMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, idempotencyKey }: { batchId: string; idempotencyKey: string }) =>
      confirmImportBatch(batchId, idempotencyKey),
    onSuccess: async () => {
      await invalidateAfterImportConfirm(queryClient);
    },
  });
}

export function useCancelImportBatchMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => cancelImportBatch(batchId),
    onSuccess: async () => {
      await invalidateAfterDocumentMutation(queryClient);
    },
  });
}
