import { PASSWORD_MIN_LENGTH } from '@bianchi-finance/shared';
import { z } from 'zod';

export const registerBodySchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome com pelo menos 2 caracteres.').max(120),
  email: z.string().trim().email('Informe um e-mail válido.').max(254),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
    .max(128),
});

export type RegisterBodyDto = z.infer<typeof registerBodySchema>;

export const loginBodySchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export type LoginBodyDto = z.infer<typeof loginBodySchema>;

export const deleteAccountBodySchema = z.object({
  password: z
    .string()
    .min(1, 'Informe sua senha atual para confirmar a exclusão da conta.')
    .max(128),
});

export type DeleteAccountBodyDto = z.infer<typeof deleteAccountBodySchema>;
