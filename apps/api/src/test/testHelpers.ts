import type { buildApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../modules/auth/sessionService.js';

export const TEST_ORIGIN = 'http://localhost:5173';

export interface TestActor {
  user: { id: string; name: string; email: string };
  cookie: string;
  csrfToken: string;
  mutationHeaders: Record<string, string>;
}

export function extractCookieValue(
  setCookieHeader: string | string[] | undefined,
  name: string,
): string {
  const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader ?? ''];
  for (const header of headers) {
    const match = header.match(new RegExp(`^${name}=([^;]+)`));
    if (match?.[1]) {
      return decodeURIComponent(match[1]);
    }
  }
  throw new Error(`Cookie ${name} not found`);
}

export async function registerTestUser(
  app: Awaited<ReturnType<typeof buildApp>>,
  name: string,
  email: string,
  origin: string = TEST_ORIGIN,
): Promise<TestActor> {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { name, email, password: 'SenhaSuperSegura123!' },
  });
  if (res.statusCode !== 201) {
    throw new Error(`Failed to register ${email}: ${res.statusCode} ${res.body}`);
  }
  const cookie = `${SESSION_COOKIE_NAME}=${extractCookieValue(res.headers['set-cookie'], SESSION_COOKIE_NAME)}`;
  const csrfToken = res.json().csrfToken as string;
  return {
    user: res.json().user as { id: string; name: string; email: string },
    cookie,
    csrfToken,
    mutationHeaders: {
      cookie,
      origin,
      'x-csrf-token': csrfToken,
    },
  };
}

export function createMinimalValidPdf(bodyText: string = 'Bianchi Finance Synthetic PDF'): Buffer {
  const content = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    `<< /Type /Pages /Kids [] /Count 0 /Producer (${bodyText}) >>`,
    'endobj',
    'xref',
    '0 3',
    '0000000000 65535 f ',
    'trailer',
    '<< /Size 3 /Root 1 0 R >>',
    'startxref',
    '0',
    '%%EOF',
  ].join('\n');
  return Buffer.from(content, 'latin1');
}

function escapePdfLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates a syntactically valid PDF 1.4 buffer with selectable Helvetica text across one or more pages
 * for deterministic local extraction tests (zero real user data).
 */
export function createSyntheticTextPdf(pagesLines: string[][]): Buffer {
  const safePages = pagesLines.length > 0 ? pagesLines : [['']];
  const objects: string[] = [];

  const pageCount = safePages.length;
  const fontObjId = 3;
  const pageObjIds: number[] = [];

  for (let i = 0; i < pageCount; i += 1) {
    pageObjIds.push(4 + i * 2);
  }

  // 1: Catalog, 2: Pages, 3: Font
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`,
  );
  objects.push(
    `${fontObjId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  );

  for (let i = 0; i < pageCount; i += 1) {
    const pageId = 4 + i * 2;
    const contentId = pageId + 1;
    const lines = safePages[i] ?? [];
    const textCommands = [
      'BT',
      '/F1 11 Tf',
      '40 760 Td',
      '16 TL',
      ...lines.map((line, idx) =>
        idx === 0 ? `(${escapePdfLiteral(line)}) Tj` : `T* (${escapePdfLiteral(line)}) Tj`,
      ),
      'ET',
    ].join('\n');

    const streamLength = Buffer.byteLength(textCommands, 'latin1');
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamLength} >>\nstream\n${textCommands}\nendstream\nendobj\n`,
    );
  }

  const header = '%PDF-1.4\n';
  let body = header;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${offsets.length}\n`;
  body += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(body, 'latin1');
}

export function buildMultipartPayload(params: {
  boundary?: string;
  fields?: Record<string, string>;
  file?: {
    fieldName?: string;
    filename: string;
    contentType: string;
    content: Buffer;
  };
}): { body: Buffer; contentType: string } {
  const boundary = params.boundary ?? '----BianchiFinanceTestBoundary987654';
  const chunks: Buffer[] = [];

  for (const [key, value] of Object.entries(params.fields ?? {})) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
        'utf8',
      ),
    );
  }

  if (params.file) {
    const fieldName = params.file.fieldName ?? 'file';
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${params.file.filename}"\r\nContent-Type: ${params.file.contentType}\r\n\r\n`,
        'utf8',
      ),
    );
    chunks.push(params.file.content);
    chunks.push(Buffer.from('\r\n', 'utf8'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}
