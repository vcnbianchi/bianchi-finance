export { Category, normalizeCategoryName } from './domain/entities/category.js';
export {
  CATEGORY_DELETED_EVENT,
  type CategoryDeletedEvent,
  type CategoryDeletedPayload,
} from './domain/events/categoryEvents.js';
export {
  CategoryUsageRegistry,
  type CategoryPort,
  type CategoryUsageProvider,
} from './application/ports/categoryPort.js';
export { CategoriesModule } from './infrastructure/categories.module.js';
export {
  CATEGORY_PORT,
  CATEGORY_USAGE_REGISTRY,
} from './infrastructure/categoriesTokens.js';
export { categories, type CategoryRecord } from './infrastructure/schema.js';
