import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from '../common.js';

export const UNCATEGORIZED_CATEGORY_FILTER = 'uncategorized' as const;
export type CategoryFilter = typeof UNCATEGORIZED_CATEGORY_FILTER | (string & {});

export const createCategoryBodySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});
export type CreateCategoryBodyInput = z.input<typeof createCategoryBodySchema>;
export type CreateCategoryBodyDto = z.output<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});
export type UpdateCategoryBodyInput = z.input<typeof updateCategoryBodySchema>;
export type UpdateCategoryBodyDto = z.output<typeof updateCategoryBodySchema>;

export const deleteCategoryQuerySchema = z.object({
  replacementCategoryId: z.string().uuid().optional(),
  uncategorize: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type DeleteCategoryQueryInput = z.input<typeof deleteCategoryQuerySchema>;
export type DeleteCategoryQueryDto = z.output<typeof deleteCategoryQuerySchema>;

export const categorySchema = z.object({
  id: uuidSchema,
  name: z.string(),
  isDefault: z.boolean(),
  transactionCount: z.number().int().min(0),
  archivedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type CategoryDto = z.infer<typeof categorySchema>;

export const categoryResponseSchema = z.object({
  category: categorySchema,
});
export type CategoryResponse = z.infer<typeof categoryResponseSchema>;

export const categoryListResponseSchema = z.object({
  categories: z.array(categorySchema),
});
export type CategoryListResponse = z.infer<typeof categoryListResponseSchema>;
