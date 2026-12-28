import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ERROR_CODES, ValidationError } from '../../domain/errors/domainError.js';

export class ZodValidationPipe<TOutput> implements PipeTransform<unknown, TOutput> {
  constructor(private readonly schema: z.ZodType<TOutput>) {}

  public transform(value: unknown): TOutput {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new ValidationError(
        firstIssue?.message ?? 'Dados de entrada inválidos.',
        ERROR_CODES.VALIDATION_ERROR,
        parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      );
    }

    return parsed.data;
  }
}
