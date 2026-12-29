import { z } from 'zod';

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});
export type CreateCategoryBodyDto = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});
export type UpdateCategoryBodyDto = z.infer<typeof updateCategorySchema>;

export const deleteCategoryQuerySchema = z.object({
  replacementCategoryId: z.string().uuid().optional(),
  uncategorize: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type DeleteCategoryQueryDto = z.infer<typeof deleteCategoryQuerySchema>;
