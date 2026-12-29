// Central Drizzle schema barrel aggregating all domain modules' schemas.
export * from '../shared/infrastructure/idempotency/schema.js';
export * from '../modules/audit/infrastructure/schema.js';
export * from '../modules/auth/infrastructure/schema.js';
export * from '../modules/accounts/infrastructure/schema.js';
export * from '../modules/cards/infrastructure/schema.js';
export * from '../modules/statements/infrastructure/schema.js';
export * from '../modules/categories/infrastructure/schema.js';
export * from '../modules/transactions/infrastructure/schema.js';
export * from '../modules/installment-purchases/infrastructure/schema.js';
export * from '../modules/expense-adjustments/infrastructure/schema.js';
export * from '../modules/imported-documents/infrastructure/schema.js';
export * from '../modules/import-batches/infrastructure/schema.js';
export * from '../modules/transaction-shares/infrastructure/schema.js';
export * from '../modules/settlements/infrastructure/schema.js';
