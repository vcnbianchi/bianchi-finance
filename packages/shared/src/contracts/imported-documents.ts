import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from '../common.js';

export const IMPORTED_DOCUMENT_TYPES = ['statement', 'bank_extract', 'receipt'] as const;
export const importedDocumentTypeSchema = z.enum(IMPORTED_DOCUMENT_TYPES, {
  error: 'Tipo de documento inválido. Selecione fatura, extrato ou cupom fiscal.',
});
export type ImportedDocumentType = z.infer<typeof importedDocumentTypeSchema>;

export const importedDocumentSchema = z.object({
  id: uuidSchema,
  documentType: z.enum(IMPORTED_DOCUMENT_TYPES),
  originalFilename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().min(0),
  sha256Hash: z.string(),
  createdAt: isoDateTimeSchema,
});
export type ImportedDocumentDto = z.infer<typeof importedDocumentSchema>;

export const importedDocumentListResponseSchema = z.object({
  documents: z.array(importedDocumentSchema),
});
export type ImportedDocumentListResponse = z.infer<typeof importedDocumentListResponseSchema>;

export const uploadImportedDocumentResponseSchema = z.object({
  document: importedDocumentSchema,
  isDuplicateUpload: z.boolean(),
  duplicateOfDocumentId: uuidSchema.nullable(),
});
export type UploadImportedDocumentResponse = z.infer<typeof uploadImportedDocumentResponseSchema>;
