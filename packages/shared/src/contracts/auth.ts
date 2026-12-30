import { z } from 'zod';
import { currencyCodeSchema, PASSWORD_MIN_LENGTH, timeZoneSchema, uuidSchema } from '../common.js';

const validEmailInputSchema = z.string().trim().max(254).pipe(z.email('Informe um e-mail válido.'));

const newPasswordInputSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
  .max(128);

export const registerBodySchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome com pelo menos 2 caracteres.').max(120),
  email: validEmailInputSchema,
  password: newPasswordInputSchema,
  timezone: timeZoneSchema.optional(),
  defaultCurrencyCode: currencyCodeSchema.optional(),
});
export type RegisterBodyInput = z.input<typeof registerBodySchema>;
export type RegisterBodyDto = z.output<typeof registerBodySchema>;

export const loginBodySchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  password: z.string().min(1).max(128),
});
export type LoginBodyInput = z.input<typeof loginBodySchema>;
export type LoginBodyDto = z.output<typeof loginBodySchema>;

export const verifyEmailBodySchema = z.object({
  token: z.string().trim().min(1, 'Informe o token de verificação.').max(256),
});
export type VerifyEmailBodyInput = z.input<typeof verifyEmailBodySchema>;
export type VerifyEmailBodyDto = z.output<typeof verifyEmailBodySchema>;

export const resendVerificationBodySchema = z.object({
  email: validEmailInputSchema,
});
export type ResendVerificationBodyInput = z.input<typeof resendVerificationBodySchema>;
export type ResendVerificationBodyDto = z.output<typeof resendVerificationBodySchema>;

export const forgotPasswordBodySchema = z.object({
  email: validEmailInputSchema,
});
export type ForgotPasswordBodyInput = z.input<typeof forgotPasswordBodySchema>;
export type ForgotPasswordBodyDto = z.output<typeof forgotPasswordBodySchema>;

export const resetPasswordBodySchema = z.object({
  token: z.string().trim().min(1, 'Informe o token de redefinição.').max(256),
  newPassword: newPasswordInputSchema,
});
export type ResetPasswordBodyInput = z.input<typeof resetPasswordBodySchema>;
export type ResetPasswordBodyDto = z.output<typeof resetPasswordBodySchema>;

export const deleteAccountBodySchema = z.object({
  password: z.string().min(1, 'Informe sua senha atual para confirmar a exclusão da conta.').max(128),
});
export type DeleteAccountBodyInput = z.input<typeof deleteAccountBodySchema>;
export type DeleteAccountBodyDto = z.output<typeof deleteAccountBodySchema>;

export const updateProfilePreferencesBodySchema = z
  .object({
    timezone: timeZoneSchema.optional(),
    defaultCurrencyCode: currencyCodeSchema.optional(),
  })
  .refine((v) => v.timezone !== undefined || v.defaultCurrencyCode !== undefined, {
    message: 'Informe ao menos uma preferência para atualizar.',
  });
export type UpdateProfilePreferencesBodyInput = z.input<typeof updateProfilePreferencesBodySchema>;
export type UpdateProfilePreferencesBodyDto = z.output<typeof updateProfilePreferencesBodySchema>;

export const authUserSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string(),
  timezone: timeZoneSchema,
  defaultCurrencyCode: currencyCodeSchema,
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authSessionResponseSchema = z.object({
  user: authUserSchema,
  csrfToken: z.string().min(1),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const authMeResponseSchema = z.object({
  user: authUserSchema,
});
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const authConfigResponseSchema = z.object({
  registrationEnabled: z.boolean(),
  emailDeliveryConfigured: z.boolean(),
});
export type AuthConfigResponse = z.infer<typeof authConfigResponseSchema>;

export const authMessageResponseSchema = z.object({
  message: z.string(),
});
export type AuthMessageResponse = z.infer<typeof authMessageResponseSchema>;

export const registerAccountResponseSchema = z.object({
  message: z.string(),
  requiresEmailVerification: z.literal(true),
});
export type RegisterAccountResponse = z.infer<typeof registerAccountResponseSchema>;
