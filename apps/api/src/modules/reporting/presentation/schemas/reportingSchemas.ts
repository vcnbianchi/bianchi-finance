import { z } from 'zod';

export const dashboardQuerySchema = z
  .object({
    year: z.coerce
      .number({ error: 'Ano de referência inválido.' })
      .int('Ano de referência inválido.')
      .min(2000, 'Ano de referência inválido.')
      .max(2100, 'Ano de referência inválido.')
      .optional(),
    month: z.coerce
      .number({ error: 'Mês de referência inválido.' })
      .int('Mês de referência inválido.')
      .min(1, 'Mês de referência inválido.')
      .max(12, 'Mês de referência inválido.')
      .optional(),
  })
  .refine((v) => (v.year === undefined) === (v.month === undefined), {
    message: 'Informe o ano e o mês de referência juntos.',
  });
