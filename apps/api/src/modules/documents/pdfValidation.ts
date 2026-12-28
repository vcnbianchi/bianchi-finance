import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import { createHash } from 'node:crypto';

const PDF_MAGIC_BYTES = Buffer.from('%PDF-', 'ascii');
const PDF_EOF_TAIL_BYTES = 1024;
const MAX_FILENAME_LENGTH = 255;

export class PdfValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = 'PdfValidationError';
    this.statusCode = statusCode;
  }
}

export function validatePdfMimeType(mimeType: string): void {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized !== 'application/pdf') {
    throw new PdfValidationError(
      'Tipo de arquivo inválido. Envie apenas documentos no formato PDF.',
      400,
    );
  }
}

export function validateAndSanitizeFilename(rawFilename: string): string {
  if (!rawFilename || typeof rawFilename !== 'string') {
    throw new PdfValidationError('Nome do arquivo não informado.', 400);
  }

  // Reject control chars, null bytes, path traversal sequences, and directory separators.
  if (
    // eslint-disable-next-line no-control-regex
    /[\x00-\x1f\x7f]/.test(rawFilename) ||
    rawFilename.includes('..') ||
    rawFilename.includes('/') ||
    rawFilename.includes('\\')
  ) {
    throw new PdfValidationError(
      'Nome de arquivo inválido. Remova caminhos ou caracteres não permitidos.',
      400,
    );
  }

  const sanitized = rawFilename
    .replace(/["'`;<>|*?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sanitized || sanitized.startsWith('.')) {
    throw new PdfValidationError('Nome de arquivo inválido.', 400);
  }

  if (sanitized.length > MAX_FILENAME_LENGTH) {
    throw new PdfValidationError('Nome do arquivo muito longo (máximo de 255 caracteres).', 400);
  }

  if (!/\.pdf$/i.test(sanitized) || sanitized.length <= 4) {
    throw new PdfValidationError('O arquivo enviado deve possuir extensão .pdf.', 400);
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
    throw new PdfValidationError('O arquivo enviado está vazio.', 400);
  }

  if (buffer.length > MAX_IMPORTED_DOCUMENT_SIZE_BYTES) {
    throw new PdfValidationError('O arquivo excede o limite máximo de 10 MB.', 413);
  }

  if (buffer.length < PDF_MAGIC_BYTES.length || !buffer.subarray(0, 5).equals(PDF_MAGIC_BYTES)) {
    throw new PdfValidationError('O arquivo enviado não é um PDF válido.', 400);
  }

  const headerSample = buffer.subarray(0, 16).toString('latin1');
  if (!/^%PDF-[12]\.\d/.test(headerSample)) {
    throw new PdfValidationError('O arquivo PDF está malformado ou corrompido.', 400);
  }

  // Per PDF specification, the %%EOF marker must appear within the last 1024 bytes.
  const tailStart = Math.max(0, buffer.length - PDF_EOF_TAIL_BYTES);
  const tailView = buffer.subarray(tailStart).toString('latin1');
  const pdfTextView = buffer.toString('latin1');

  const hasEofAtTail = tailView.includes('%%EOF');
  const hasIndirectObject =
    /\b\d+\s+\d+\s+obj\b/.test(pdfTextView) && /\bendobj\b/.test(pdfTextView);
  if (!hasEofAtTail || !hasIndirectObject) {
    throw new PdfValidationError(
      'O arquivo PDF está malformado ou incompleto e não pôde ser lido.',
      400,
    );
  }

  if (hasPdfEncryptDictionary(pdfTextView)) {
    throw new PdfValidationError(
      'PDF criptografado ou protegido por senha não é suportado. Remova a proteção e tente novamente.',
      400,
    );
  }

  const sha256Hash = createHash('sha256').update(buffer).digest('hex');

  return {
    sizeBytes: buffer.length,
    sha256Hash,
  };
}

export function buildContentDispositionHeader(filename: string): string {
  const asciiFallback = filename
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_');

  const encodedFilename = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;
}
