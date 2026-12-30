// @ts-check

import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const FRAMEWORK_AND_ORM_PATTERNS = {
  group: ['@nestjs/*', 'fastify', '@fastify/*', 'drizzle-orm', 'drizzle-orm/*', 'pg', '@aws-sdk/*'],
  message:
    'Domain and application layers must not depend on NestJS, Fastify, Drizzle, pg, or external SDKs (ADR-0005 / ADR-0007).',
};

const DOMAIN_FORBIDDEN_LAYERS = {
  group: [
    '**/application/**',
    '**/infrastructure/**',
    '**/presentation/**',
    '../application/**',
    '../infrastructure/**',
    '../presentation/**',
  ],
  message:
    'Domain layer must not import from application, infrastructure, or presentation layers (ADR-0005 / ADR-0007).',
};

const APPLICATION_FORBIDDEN_LAYERS = {
  group: ['**/infrastructure/**', '**/presentation/**', '../infrastructure/**', '../presentation/**'],
  message: 'Application layer must not import from infrastructure or presentation layers (ADR-0005 / ADR-0007).',
};

const ALL_DDD_MODULES = [
  'audit',
  'auth',
  'accounts',
  'cards',
  'categories',
  'statements',
  'transactions',
  'installment-purchases',
  'expense-adjustments',
  'imported-documents',
  'import-batches',
  'transaction-shares',
  'settlements',
];

const MODULE_INTERNAL_LAYERS = ['domain', 'application', 'infrastructure', 'presentation'];

const CROSS_MODULE_INTERNAL_PATTERNS = {
  group: ALL_DDD_MODULES.flatMap((mod) =>
    MODULE_INTERNAL_LAYERS.flatMap((layer) => [
      `../../../modules/${mod}/${layer}/**`,
      `../../../../modules/${mod}/${layer}/**`,
      `../../${mod}/${layer}/**`,
      `../../../${mod}/${layer}/**`,
      `../${mod}/${layer}/**`,
    ]),
  ),
  message: 'Cross-module imports must go through the target module public index.ts only (ADR-0005 / ADR-0007).',
};

const MODULES_NO_BFF = {
  group: ['**/bff/**', '**/bff', '../bff/**', '../../bff/**', '../../../bff/**', '../../../../bff/**'],
  message: 'Domain modules must never import from the BFF composition layer (ADR-0007).',
};

const BFF_NO_DIRECT_SCHEMA = {
  group: ['drizzle-orm', 'drizzle-orm/*', 'pg', '**/schema', '**/schema.js', '**/db/schema*'],
  message:
    'BFF modules must compose data strictly via public Query Ports from domain modules, never direct Drizzle schemas (ADR-0007).',
};

/**
 * Explicit acyclic DAG of permitted inter-module dependencies across the 13 DDD aggregate modules (ADR-0007).
 * Any module not listed under a module's allowed dependencies is statically blocked by ESLint.
 * @type {Record<string, string[]>}
 */
const ALLOWED_MODULE_DEPS = {
  audit: [],
  auth: [],
  accounts: ['auth'],
  cards: ['auth'],
  categories: ['auth'],
  statements: ['auth', 'cards'],
  transactions: ['auth', 'audit', 'accounts', 'cards', 'categories', 'statements'],
  'installment-purchases': ['auth', 'cards', 'categories', 'statements', 'transactions'],
  'expense-adjustments': ['auth', 'accounts', 'cards', 'statements', 'transactions'],
  'imported-documents': ['auth'],
  'import-batches': [
    'auth',
    'audit',
    'accounts',
    'cards',
    'categories',
    'statements',
    'transactions',
    'imported-documents',
  ],
  'transaction-shares': ['auth', 'audit', 'categories', 'statements', 'transactions', 'expense-adjustments'],
  settlements: ['auth', 'accounts', 'transactions', 'transaction-shares'],
};

/**
 * Helper to avoid ESLint flat-config rule replacement across overlapping file globs.
 * @param {Array<{ group: string[]; message: string }>} patterns
 */
function restrictImports(patterns) {
  return {
    'no-restricted-imports': ['error', { patterns }],
  };
}

/**
 * Builds the forbidden cross-module import pattern for a given DDD module based on ALLOWED_MODULE_DEPS.
 * @param {string} moduleName
 */
function buildDagRestrictionFor(moduleName) {
  const allowed = new Set(ALLOWED_MODULE_DEPS[moduleName] ?? []);
  const forbidden = ALL_DDD_MODULES.filter((target) => target !== moduleName && !allowed.has(target));
  if (forbidden.length === 0) return null;

  return {
    group: forbidden.flatMap((target) => [
      `../${target}`,
      `../${target}/**`,
      `../../${target}`,
      `../../${target}/**`,
      `../../../${target}`,
      `../../../${target}/**`,
      `**/modules/${target}`,
      `**/modules/${target}/**`,
    ]),
    message: `Module "${moduleName}" violates the acyclic DDD dependency DAG (ADR-0007). Allowed targets: [${[...allowed].join(', ')}].`,
  };
}

const API_APPS = 'api';

const perModuleDagConfigs = ALL_DDD_MODULES.flatMap((moduleName) => {
  const dagRule = buildDagRestrictionFor(moduleName);
  const extra = dagRule ? [MODULES_NO_BFF, dagRule] : [MODULES_NO_BFF];

  return [
    {
      files: [`apps/${API_APPS}/src/modules/${moduleName}/domain/**/*.ts`],
      rules: restrictImports([
        FRAMEWORK_AND_ORM_PATTERNS,
        DOMAIN_FORBIDDEN_LAYERS,
        CROSS_MODULE_INTERNAL_PATTERNS,
        ...extra,
      ]),
    },
    {
      files: [`apps/${API_APPS}/src/modules/${moduleName}/application/**/*.ts`],
      rules: restrictImports([
        FRAMEWORK_AND_ORM_PATTERNS,
        APPLICATION_FORBIDDEN_LAYERS,
        CROSS_MODULE_INTERNAL_PATTERNS,
        ...extra,
      ]),
    },
    {
      files: [`apps/${API_APPS}/src/modules/${moduleName}/{infrastructure,presentation}/**/*.ts`],
      rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS, ...extra]),
    },
    {
      files: [`apps/${API_APPS}/src/modules/${moduleName}/*.ts`],
      ignores: [`apps/${API_APPS}/src/modules/${moduleName}/*.integration.test.ts`],
      rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS, ...extra]),
    },
  ];
});

const SHARED_PACKAGE_FORBIDDEN_IMPORTS = {
  group: [
    '@bianchi-finance/api',
    '@bianchi-finance/web',
    '**/apps/**',
    '../apps/**',
    '../../apps/**',
    '../../../apps/**',
    'react',
    'react-dom',
    'react-dom/*',
    '@fluentui/*',
    '@nestjs/*',
    'fastify',
    '@fastify/*',
    'drizzle-orm',
    'drizzle-orm/*',
    'pg',
    '@aws-sdk/*',
    'node:*',
  ],
  message:
    'packages/shared must stay framework-agnostic and never import from apps/*, Node built-ins, DOM/React, or backend SDKs.',
};

const WEB_FORBIDDEN_IMPORTS = {
  group: [
    '@bianchi-finance/api',
    '**/apps/api/**',
    '../../../../api/**',
    '../../../../../api/**',
    '../../../../../../api/**',
    '@nestjs/*',
    'fastify',
    '@fastify/*',
    'drizzle-orm',
    'drizzle-orm/*',
    'pg',
    '@aws-sdk/*',
  ],
  message:
    'apps/web must never import from apps/api or backend-only packages; share contracts via @bianchi-finance/shared.',
};

const ALL_WEB_FEATURES = [
  'auth',
  'health',
  'support',
  'dashboard',
  'accounts',
  'credit-cards',
  'categories',
  'sharing',
  'settings',
  'transactions',
  'documents',
];

const WEB_FEATURE_INTERNAL_DIRS = ['api', 'hooks', 'components', 'pages', 'model'];

/**
 * Explicit acyclic DAG of permitted inter-feature dependencies in apps/web/src/features (ADR-0014).
 * @type {Record<string, string[]>}
 */
const ALLOWED_WEB_FEATURE_DEPS = {
  auth: [],
  health: [],
  support: [],
  dashboard: ['auth'],
  accounts: [],
  'credit-cards': [],
  categories: [],
  sharing: ['auth', 'accounts', 'categories'],
  settings: ['auth', 'accounts', 'credit-cards', 'categories'],
  transactions: ['auth', 'accounts', 'credit-cards', 'categories', 'sharing'],
  documents: ['auth', 'accounts', 'credit-cards', 'categories', 'transactions'],
};

const WEB_SHARED_FORBIDDEN_LAYERS = {
  group: [
    '**/features/**',
    '**/app/**',
    '../features/**',
    '../../features/**',
    '../../../features/**',
    '../app/**',
    '../../app/**',
    '../../../app/**',
  ],
  message: 'apps/web/src/shared must stay feature-agnostic and never import from features/* or app/* (ADR-0014).',
};

const WEB_FEATURE_FORBIDDEN_APP = {
  group: ['**/app/**', '../app/**', '../../app/**', '../../../app/**', '../../../../app/**'],
  message: 'Frontend features must never import from app/* composition root (ADR-0014).',
};

const WEB_CROSS_FEATURE_INTERNAL_PATTERNS = {
  group: ALL_WEB_FEATURES.flatMap((feat) =>
    WEB_FEATURE_INTERNAL_DIRS.flatMap((dir) => [
      `../${feat}/${dir}/**`,
      `../../${feat}/${dir}/**`,
      `../../../${feat}/${dir}/**`,
      `**/features/${feat}/${dir}/**`,
    ]),
  ),
  message: 'Cross-feature imports must go through the target feature public index.ts only (ADR-0014).',
};

const WEB_CROSS_FEATURE_ROUTES_PATTERNS = {
  group: ALL_WEB_FEATURES.flatMap((feat) => [
    `../${feat}/routes`,
    `../${feat}/routes.*`,
    `../../${feat}/routes`,
    `../../${feat}/routes.*`,
    `../../../${feat}/routes`,
    `../../../${feat}/routes.*`,
    `**/features/${feat}/routes`,
    `**/features/${feat}/routes.*`,
  ]),
  message: 'Feature routes.ts entrypoints are reserved exclusively for app/router.tsx lazy loading (ADR-0014).',
};

/**
 * @param {string} featureName
 */
function buildWebFeatureDagRestrictionFor(featureName) {
  const allowed = new Set(ALLOWED_WEB_FEATURE_DEPS[featureName] ?? []);
  const forbidden = ALL_WEB_FEATURES.filter((target) => target !== featureName && !allowed.has(target));
  if (forbidden.length === 0) return null;

  return {
    group: forbidden.flatMap((target) => [
      `../${target}`,
      `../${target}/**`,
      `../../${target}`,
      `../../${target}/**`,
      `../../../${target}`,
      `../../../${target}/**`,
      `**/features/${target}`,
      `**/features/${target}/**`,
    ]),
    message: `Web feature "${featureName}" violates the acyclic feature dependency DAG (ADR-0014). Allowed targets: [${[...allowed].join(', ')}].`,
  };
}

const perWebFeatureDagConfigs = ALL_WEB_FEATURES.map((featureName) => {
  const dagRule = buildWebFeatureDagRestrictionFor(featureName);
  const patterns = [
    WEB_FORBIDDEN_IMPORTS,
    WEB_FEATURE_FORBIDDEN_APP,
    WEB_CROSS_FEATURE_INTERNAL_PATTERNS,
    WEB_CROSS_FEATURE_ROUTES_PATTERNS,
    ...(dagRule ? [dagRule] : []),
  ];

  return {
    files: [`apps/web/src/features/${featureName}/**/*.{ts,tsx}`],
    rules: restrictImports(patterns),
  };
});

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.turbo/**',
      '**/coverage/**',
      'test-results/**',
      'playwright-report/**',
      'apps/api/drizzle/**',
    ],
  },
  {
    files: ['**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  // Shared package boundary: pure TypeScript contracts & domain helpers only
  {
    files: ['packages/shared/src/**/*.ts'],
    rules: restrictImports([SHARED_PACKAGE_FORBIDDEN_IMPORTS]),
  },
  // Frontend package boundary + React Hooks safety rules
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...restrictImports([WEB_FORBIDDEN_IMPORTS]),
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  // Frontend shared layer boundary (ADR-0014)
  {
    files: ['apps/web/src/shared/**/*.{ts,tsx}'],
    rules: restrictImports([WEB_FORBIDDEN_IMPORTS, WEB_SHARED_FORBIDDEN_LAYERS]),
  },
  // Frontend app composition root & entry boundary (public feature index.ts / routes.ts only — ADR-0014)
  {
    files: ['apps/web/src/app/**/*.{ts,tsx}', 'apps/web/src/main.tsx'],
    rules: restrictImports([WEB_FORBIDDEN_IMPORTS, WEB_CROSS_FEATURE_INTERNAL_PATTERNS]),
  },
  // Frontend 11 feature modules — public index.ts + acyclic DAG + no app imports (ADR-0014)
  ...perWebFeatureDagConfigs,
  // Shared Kernel layer purity
  {
    files: [`apps/${API_APPS}/src/shared/domain/**/*.ts`],
    rules: restrictImports([FRAMEWORK_AND_ORM_PATTERNS, DOMAIN_FORBIDDEN_LAYERS, MODULES_NO_BFF]),
  },
  {
    files: [`apps/${API_APPS}/src/shared/application/**/*.ts`],
    rules: restrictImports([FRAMEWORK_AND_ORM_PATTERNS, APPLICATION_FORBIDDEN_LAYERS, MODULES_NO_BFF]),
  },
  // 13 DDD Aggregate Modules — 4-layer purity + public barrel + full acyclic DAG + no BFF
  ...perModuleDagConfigs,
  // Explicit BFF Composition Layer (apps/api/src/bff/*) — 4-layer purity + public Query Ports only
  {
    files: [`apps/${API_APPS}/src/bff/*/domain/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      DOMAIN_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      BFF_NO_DIRECT_SCHEMA,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/bff/*/application/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      APPLICATION_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      BFF_NO_DIRECT_SCHEMA,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/bff/*/{infrastructure,presentation}/**/*.ts`],
    rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS, BFF_NO_DIRECT_SCHEMA]),
  },
  // Disable stylistic ESLint rules that conflict with Prettier
  eslintConfigPrettier,
);
