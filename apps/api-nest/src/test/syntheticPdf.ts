function escapePdfLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates a syntactically valid PDF 1.4 buffer with selectable Helvetica text across one or more pages
 * for deterministic local extraction and E2E tests (zero real user data).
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
