// @ts-check

import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const FRAMEWORK_AND_ORM_PATTERNS = {
  group: [
    '@nestjs/*',
    'fastify',
    '@fastify/*',
    'drizzle-orm',
    'drizzle-orm/*',
    'pg',
    '@aws-sdk/*',
  ],
  message:
    'Domain and application layers must not depend on NestJS, Fastify, Drizzle, pg, or external SDKs (ADR-0005).',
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
    'Domain layer must not import from application, infrastructure, or presentation layers (ADR-0005).',
};

const APPLICATION_FORBIDDEN_LAYERS = {
  group: [
    '**/infrastructure/**',
    '**/presentation/**',
    '../infrastructure/**',
    '../presentation/**',
  ],
  message:
    'Application layer must not import from infrastructure or presentation layers (ADR-0005).',
};

const CROSS_MODULE_INTERNAL_PATTERNS = {
  group: [
    '../../../modules/*/{domain,application,infrastructure,presentation}/**',
    '../../../../modules/*/{domain,application,infrastructure,presentation}/**',
    '../../{auth,ledger,documents,sharing,reporting,audit}/{domain,application,infrastructure,presentation}/**',
    '../../../{auth,ledger,documents,sharing,reporting,audit}/{domain,application,infrastructure,presentation}/**',
  ],
  message:
    'Cross-module imports must go through the target module public index.ts only (ADR-0005).',
};

const LEDGER_NO_SHARING = {
  group: ['**/sharing/**', '**/sharing', '../sharing/**', '../../sharing/**'],
  message: 'Ledger is the independent core and must never import from sharing (ADR-0005).',
};

const AUTH_NO_DOMAIN_MODULES = {
  group: [
    '**/ledger/**',
    '**/documents/**',
    '**/sharing/**',
    '../ledger/**',
    '../documents/**',
    '../sharing/**',
  ],
  message:
    'Auth must coordinate with other modules via DomainEventBus rather than direct imports (ADR-0005).',
};

const REPORTING_NO_DIRECT_SCHEMA = {
  group: ['drizzle-orm', 'drizzle-orm/*', '**/schema', '**/schema.js', '**/legacySchema*'],
  message:
    'Reporting must read through public Query Ports from owning modules instead of direct Drizzle schemas (ADR-0005).',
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

const API_APPS = '{api,api-nest}';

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
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  // Shared Kernel layer purity
  {
    files: [`apps/${API_APPS}/src/shared/domain/**/*.ts`],
    rules: restrictImports([FRAMEWORK_AND_ORM_PATTERNS, DOMAIN_FORBIDDEN_LAYERS]),
  },
  {
    files: [`apps/${API_APPS}/src/shared/application/**/*.ts`],
    rules: restrictImports([FRAMEWORK_AND_ORM_PATTERNS, APPLICATION_FORBIDDEN_LAYERS]),
  },
  // Default module layer boundaries (all modules)
  {
    files: [`apps/${API_APPS}/src/modules/*/domain/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      DOMAIN_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/*/application/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      APPLICATION_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/*/{infrastructure,presentation}/**/*.ts`],
    rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS]),
  },
  // Module-specific architectural invariants (merged with layer rules so nothing is shadowed)
  {
    files: [`apps/${API_APPS}/src/modules/ledger/domain/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      DOMAIN_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      LEDGER_NO_SHARING,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/ledger/application/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      APPLICATION_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      LEDGER_NO_SHARING,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/ledger/{infrastructure,presentation}/**/*.ts`],
    rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS, LEDGER_NO_SHARING]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/auth/domain/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      DOMAIN_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      AUTH_NO_DOMAIN_MODULES,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/auth/application/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      APPLICATION_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      AUTH_NO_DOMAIN_MODULES,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/auth/{infrastructure,presentation}/**/*.ts`],
    rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS, AUTH_NO_DOMAIN_MODULES]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/reporting/domain/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      DOMAIN_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      REPORTING_NO_DIRECT_SCHEMA,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/reporting/application/**/*.ts`],
    rules: restrictImports([
      FRAMEWORK_AND_ORM_PATTERNS,
      APPLICATION_FORBIDDEN_LAYERS,
      CROSS_MODULE_INTERNAL_PATTERNS,
      REPORTING_NO_DIRECT_SCHEMA,
    ]),
  },
  {
    files: [`apps/${API_APPS}/src/modules/reporting/{infrastructure,presentation}/**/*.ts`],
    rules: restrictImports([CROSS_MODULE_INTERNAL_PATTERNS, REPORTING_NO_DIRECT_SCHEMA]),
  },
);
