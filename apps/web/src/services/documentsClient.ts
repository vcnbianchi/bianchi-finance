import type {
  ImportedDocumentDto,
  ImportedDocumentType,
  UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import { buildCsrfHeaders, parseApiErrorResponse, requestJson } from './httpClient.js';

const OBJECT_URL_REVOKE_DELAY_MS = 10_000;

export async function listImportedDocuments(
  signal?: AbortSignal,
): Promise<ImportedDocumentDto[]> {
  const data = await requestJson<{ documents: ImportedDocumentDto[] }>('/imported-documents', {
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

  return (await response.json()) as UploadImportedDocumentResponse;
}

export async function downloadImportedDocument(id: string, filename: string): Promise<void> {
  const response = await fetch(`/imported-documents/${id}/download`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(
      response,
      `Não foi possível baixar o documento (${response.status}).`,
    );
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

export async function deleteImportedDocument(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<void> {
  await requestJson<void>(`/imported-documents/${id}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}
