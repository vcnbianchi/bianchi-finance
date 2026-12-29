import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import { createHash } from 'node:crypto';
import {
  PayloadTooLargeError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';

const PDF_MAGIC_BYTES = Buffer.from('%PDF-', 'ascii');
const PDF_EOF_TAIL_BYTES = 1024;
const MAX_FILENAME_LENGTH = 255;

export function validatePdfMimeType(mimeType: string): void {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized !== 'application/pdf') {
    throw new ValidationError(
      'Tipo de arquivo inválido. Envie apenas documentos no formato PDF.',
      'INVALID_PDF_MIME_TYPE',
    );
  }
}

export function validateAndSanitizeFilename(rawFilename: string): string {
  if (!rawFilename || typeof rawFilename !== 'string') {
    throw new ValidationError('Nome do arquivo não informado.', 'MISSING_FILENAME');
  }

  // Reject control chars, null bytes, path traversal sequences, and directory separators (SEC-05).
  if (
    // eslint-disable-next-line no-control-regex
    /[\x00-\x1f\x7f]/.test(rawFilename) ||
    rawFilename.includes('..') ||
    rawFilename.includes('/') ||
    rawFilename.includes('\\')
  ) {
    throw new ValidationError(
      'Nome de arquivo inválido. Remova caminhos ou caracteres não permitidos.',
      'INVALID_FILENAME',
    );
  }

  const sanitized = rawFilename
    .replace(/["'`;<>|*?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sanitized || sanitized.startsWith('.')) {
    throw new ValidationError('Nome de arquivo inválido.', 'INVALID_FILENAME');
  }

  if (sanitized.length > MAX_FILENAME_LENGTH) {
    throw new ValidationError(
      'Nome do arquivo muito longo (máximo de 255 caracteres).',
      'FILENAME_TOO_LONG',
    );
  }

  if (!/\.pdf$/i.test(sanitized) || sanitized.length <= 4) {
    throw new ValidationError(
      'O arquivo enviado deve possuir extensão .pdf.',
      'INVALID_FILENAME_EXTENSION',
    );
  }

  return sanitized;
}

function hasPdfEncryptDictionary(pdfText: string): boolean {
  const encryptEntryRegex = /\/([A-Za-z0-9#]+)\s+(?:\d+\s+\d+\s+R\b|<<)/g;
  for (const match of pdfText.matchAll(encryptEntryRegex)) {
    const rawName = match[1];
    if (!rawName) continue;
    const decodedName = rawName.replace(/#([0-9a-fA-F]{2})/g, (_m, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
    if (decodedName === 'Encrypt') {
      return true;
    }
  }
  return false;
}

export interface ValidatedPdfMetadata {
  sizeBytes: number;
  sha256Hash: string;
}

export function validatePdfBuffer(buffer: Buffer): ValidatedPdfMetadata {
  if (buffer.length === 0) {
    throw new ValidationError('O arquivo enviado está vazio.', 'EMPTY_PDF_FILE');
  }

  if (buffer.length > MAX_IMPORTED_DOCUMENT_SIZE_BYTES) {
    throw new PayloadTooLargeError(
      'O arquivo excede o limite máximo de 10 MB.',
      'PDF_FILE_TOO_LARGE',
    );
  }

  if (buffer.length < PDF_MAGIC_BYTES.length || !buffer.subarray(0, 5).equals(PDF_MAGIC_BYTES)) {
    throw new ValidationError('O arquivo enviado não é um PDF válido.', 'INVALID_PDF_MAGIC_BYTES');
  }

  const headerSample = buffer.subarray(0, 16).toString('latin1');
  if (!/^%PDF-[12]\.\d/.test(headerSample)) {
    throw new ValidationError(
      'O arquivo PDF está malformado ou corrompido.',
      'MALFORMED_PDF_HEADER',
    );
  }

  // Per PDF specification, the %%EOF marker must appear within the last 1024 bytes.
  const tailStart = Math.max(0, buffer.length - PDF_EOF_TAIL_BYTES);
  const tailView = buffer.subarray(tailStart).toString('latin1');
  const pdfTextView = buffer.toString('latin1');

  const hasEofAtTail = tailView.includes('%%EOF');
  const hasIndirectObject =
    /\b\d+\s+\d+\s+obj\b/.test(pdfTextView) && /\bendobj\b/.test(pdfTextView);
  if (!hasEofAtTail || !hasIndirectObject) {
    throw new ValidationError(
      'O arquivo PDF está malformado ou incompleto e não pôde ser lido.',
      'MALFORMED_PDF_STRUCTURE',
    );
  }

  if (hasPdfEncryptDictionary(pdfTextView)) {
    throw new ValidationError(
      'PDF criptografado ou protegido por senha não é suportado. Remova a proteção e tente novamente.',
      'ENCRYPTED_PDF_UNSUPPORTED',
    );
  }

  const sha256Hash = createHash('sha256').update(buffer).digest('hex');

  return {
    sizeBytes: buffer.length,
    sha256Hash,
  };
}

export function buildContentDispositionHeader(filename: string): string {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');

  const encodedFilename = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;
}
