import {
  confirmImportBatchResponseSchema,
  importBatchDetailResponseSchema,
  importBatchItemResponseSchema,
  importBatchListResponseSchema,
  importBatchSummaryResponseSchema,
  importedDocumentListResponseSchema,
  uploadImportedDocumentResponseSchema,
  type ConfirmImportBatchBodyInput,
  type ConfirmImportBatchResponse,
  type CreateImportBatchBodyInput,
  type ImportBatchDetailDto,
  type ImportBatchItemDto,
  type ImportBatchSummaryDto,
  type ImportedDocumentDto,
  type ImportedDocumentType,
  type UpdateImportBatchItemBodyInput,
  type UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import { buildCsrfHeaders, parseApiErrorResponse, parseApiResponse, requestJson, requestVoid } from './httpClient.js';

const OBJECT_URL_REVOKE_DELAY_MS = 10_000;

export async function listImportedDocuments(signal?: AbortSignal): Promise<ImportedDocumentDto[]> {
  const data = await requestJson('/imported-documents', importedDocumentListResponseSchema, {
    signal,
  });
  return data.documents;
}

export async function uploadImportedDocument(
  input: { file: File; documentType: ImportedDocumentType },
  csrfTokenOverride?: string | null,
): Promise<UploadImportedDocumentResponse> {
  const formData = new FormData();
  formData.append('documentType', input.documentType);
  formData.append('file', input.file, input.file.name);

  const response = await fetch('/imported-documents', {
    method: 'POST',
    credentials: 'include',
    headers: buildCsrfHeaders(csrfTokenOverride),
    body: formData,
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, `Erro ao enviar documento (${response.status}).`);
  }

  const raw: unknown = await response.json();
  return parseApiResponse(uploadImportedDocumentResponseSchema, raw, {
    url: '/imported-documents',
    method: 'POST',
  });
}

export async function downloadImportedDocument(id: string, filename: string): Promise<void> {
  const response = await fetch(`/imported-documents/${id}/download`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, `Não foi possível baixar o documento (${response.status}).`);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Defer revocation so browsers finish reading the Blob stream before the URL is invalidated.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), OBJECT_URL_REVOKE_DELAY_MS);
}

export async function deleteImportedDocument(id: string, csrfTokenOverride?: string | null): Promise<void> {
  await requestVoid(`/imported-documents/${id}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}

export async function createImportBatch(
  documentId: string,
  options: CreateImportBatchBodyInput = {},
  csrfTokenOverride?: string | null,
): Promise<ImportBatchDetailDto> {
  return requestJson(`/imported-documents/${documentId}/import-batch`, importBatchDetailResponseSchema, {
    method: 'POST',
    body: options,
    csrfTokenOverride,
  });
}

export async function listImportBatches(signal?: AbortSignal): Promise<ImportBatchSummaryDto[]> {
  const data = await requestJson('/import-batches', importBatchListResponseSchema, {
    signal,
  });
  return data.batches;
}

export async function getImportBatchDetail(batchId: string, signal?: AbortSignal): Promise<ImportBatchDetailDto> {
  return requestJson(`/import-batches/${batchId}`, importBatchDetailResponseSchema, { signal });
}

export type UpdateImportBatchItemInput = UpdateImportBatchItemBodyInput;

export async function updateImportBatchItem(
  batchId: string,
  itemId: string,
  patch: UpdateImportBatchItemInput,
  csrfTokenOverride?: string | null,
): Promise<ImportBatchItemDto> {
  const data = await requestJson(`/import-batches/${batchId}/items/${itemId}`, importBatchItemResponseSchema, {
    method: 'PATCH',
    body: patch,
    csrfTokenOverride,
  });
  return data.item;
}

export async function confirmImportBatch(
  batchId: string,
  idempotencyKey: string,
  csrfTokenOverride?: string | null,
): Promise<ConfirmImportBatchResponse> {
  const body: ConfirmImportBatchBodyInput = { idempotencyKey };
  return requestJson(`/import-batches/${batchId}/confirm`, confirmImportBatchResponseSchema, {
    method: 'POST',
    body,
    csrfTokenOverride,
  });
}

export async function cancelImportBatch(
  batchId: string,
  csrfTokenOverride?: string | null,
): Promise<ImportBatchSummaryDto> {
  const data = await requestJson(`/import-batches/${batchId}/cancel`, importBatchSummaryResponseSchema, {
    method: 'POST',
    body: {},
    csrfTokenOverride,
  });
  return data.batch;
}
