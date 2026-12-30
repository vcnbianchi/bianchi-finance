import type { BianchiApiApp } from '../app.js';
import { EMAIL_SENDER_PORT, InMemoryEmailSender, SESSION_COOKIE_NAME } from '../modules/auth/index.js';

export const TEST_ORIGIN = 'http://localhost:5173';

export interface TestActor {
  user: { id: string; name: string; email: string; timezone: string; defaultCurrencyCode: string };
  cookie: string;
  csrfToken: string;
  mutationHeaders: Record<string, string>;
}

export function extractCookieValue(setCookieHeader: string | string[] | undefined, name: string): string {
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
  app: BianchiApiApp,
  name: string,
  email: string,
  origin: string = TEST_ORIGIN,
  password: string = 'SenhaSuperSegura123!',
): Promise<TestActor> {
  const regRes = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { name, email, password },
  });
  if (regRes.statusCode !== 201) {
    throw new Error(`Failed to register ${email}: ${regRes.statusCode} ${regRes.body}`);
  }

  const emailSender = app.get<unknown>(EMAIL_SENDER_PORT);
  if (!(emailSender instanceof InMemoryEmailSender)) {
    throw new Error('registerTestUser requires InMemoryEmailSender to complete e-mail verification.');
  }

  const verificationToken = emailSender.extractLastTokenFor(email, 'verify-email');
  if (!verificationToken) {
    throw new Error(`Verification e-mail token not captured for ${email}`);
  }

  const verifyRes = await app.inject({
    method: 'POST',
    url: '/auth/verify-email',
    payload: { token: verificationToken },
  });
  if (verifyRes.statusCode !== 200) {
    throw new Error(`Failed to verify ${email}: ${verifyRes.statusCode} ${verifyRes.body}`);
  }

  const loginRes = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
  });
  if (loginRes.statusCode !== 200) {
    throw new Error(`Failed to login ${email}: ${loginRes.statusCode} ${loginRes.body}`);
  }

  const cookie = `${SESSION_COOKIE_NAME}=${extractCookieValue(loginRes.headers['set-cookie'], SESSION_COOKIE_NAME)}`;
  const csrfToken = loginRes.json().csrfToken as string;
  return {
    user: loginRes.json().user as {
      id: string;
      name: string;
      email: string;
      timezone: string;
      defaultCurrencyCode: string;
    },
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

export { createSyntheticTextPdf } from './syntheticPdf.js';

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
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`, 'utf8'),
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
