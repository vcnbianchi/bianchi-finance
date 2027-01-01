#!/usr/bin/env node
/**
 * Verificação objetiva das regras do docs/DESIGN.md.
 *
 * Erro (reprova): cor hexadecimal fora de tema, logo e cor de terceiro.
 * Aviso: tamanho de fonte literal e largura de diálogo fora dos tamanhos
 * oficiais. Esses dois itens ainda têm ocorrências legadas registradas na
 * seção 9 do DESIGN.md e viram erro com --strict após a correção delas.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const sourceDir = path.join(root, 'apps', 'web', 'src');
const strict = process.argv.includes('--strict');
const extensions = new Set(['.ts', '.tsx', '.css']);
const hexAllowlist = [
  /ThemeProvider\.tsx$/,
  /BrandLogos\.tsx$/,
  /(^|\/)(theme|themes|brand|logos?)(\/|$)/i,
  /(card|flag).*\.tsx$/i,
];
const allowedDialogWidths = new Set([480, 560, 680]);

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(fullPath)));
    else if (extensions.has(path.extname(entry.name))) files.push(fullPath);
  }
  return files;
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

const errors = [];
const warnings = [];
const files = await listFiles(sourceDir);

for (const file of files) {
  const relative = path.relative(root, file).split(path.sep).join('/');
  const text = await readFile(file, 'utf8');

  if (!hexAllowlist.some((pattern) => pattern.test(relative))) {
    for (const match of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      errors.push(
        `${relative}:${lineOf(text, match.index)} hexadecimal ${match[0]} fora de tema, logo e cor de terceiro`,
      );
    }
  }

  for (const match of text.matchAll(/fontSize\s*:\s*['"]?\d+(?:\.\d+)?(?:px)?['"]?/g)) {
    warnings.push(
      `${relative}:${lineOf(text, match.index)} tamanho de fonte literal (${match[0]}); use token`,
    );
  }

  if (/Dialog/.test(relative) || /DialogSurface|dialogSurface/.test(text)) {
    for (const match of text.matchAll(/(?:maxWidth|width)\s*:\s*['"](\d+)px['"]/g)) {
      const width = Number(match[1]);
      if (!allowedDialogWidths.has(width)) {
        warnings.push(
          `${relative}:${lineOf(text, match.index)} largura de diálogo ${width}px fora de 480, 560 e 680 px`,
        );
      }
    }
  }
}

for (const warning of warnings) console.warn(`aviso: ${warning}`);
for (const error of errors) console.error(`erro: ${error}`);

if (errors.length > 0 || (strict && warnings.length > 0)) {
  console.error(
    `design:check reprovou com ${errors.length} erro(s) e ${warnings.length} aviso(s).`,
  );
  process.exit(1);
}

console.log(
  `design:check aprovado em ${files.length} arquivo(s), com ${warnings.length} aviso(s) legado(s).`,
);
