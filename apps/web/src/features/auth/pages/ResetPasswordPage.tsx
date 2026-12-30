import { PASSWORD_MIN_LENGTH } from '@bianchi-finance/shared';
import { Button, Input, Link, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { resetPasswordWithToken } from '../api/authApi.js';
import { useAuthCardStyles } from '../components/authCardStyles.js';
import { useAuthSession } from '../hooks/AuthSessionProvider.js';

const resetPasswordFormSchema = z
  .object({
    token: z.string().trim().min(1, 'Informe o código de redefinição.').max(256),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
      .max(128),
    confirmPassword: z.string().min(1, 'Confirme sua nova senha.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'As senhas informadas não coincidem.',
    path: ['confirmPassword'],
  });

type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;

export function ResetPasswordPage() {
  const styles = useAuthCardStyles();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clearSessionNotice } = useAuthSession();

  const initialToken = searchParams.get('token') ?? '';
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: {
      token: initialToken,
      newPassword: '',
      confirmPassword: '',
    },
  });

  function goToLogin() {
    clearSessionNotice();
    navigate('/login');
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setErrorMessage(null);

    try {
      const response = await resetPasswordWithToken(values.token, values.newPassword);
      setSuccessMessage(response.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível redefinir sua senha.'));
    }
  });

  return (
    <section className={styles.card} aria-label="Redefinir senha">
      <div className={styles.header}>
        <h1 className={styles.title}>Redefinir senha</h1>
        <span className={styles.subtitle}>Escolha uma nova senha para sua conta</span>
      </div>

      {successMessage ? (
        <>
          <MessageBar intent="success">
            <MessageBarBody>{successMessage}</MessageBarBody>
          </MessageBar>
          <Button appearance="primary" className={styles.submitButton} onClick={goToLogin}>
            Ir para o login
          </Button>
        </>
      ) : (
        <form className={styles.form} onSubmit={(ev) => void onSubmit(ev)}>
          <div className={styles.fields}>
            {!initialToken ? (
              <Controller
                control={form.control}
                name="token"
                render={({ field, fieldState }) => (
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="reset-token">
                      Código de redefinição
                    </label>
                    <Input
                      id="reset-token"
                      type="text"
                      className={styles.input}
                      required
                      value={field.value}
                      onChange={(_ev, data) => field.onChange(data.value)}
                      onBlur={field.onBlur}
                    />
                    {fieldState.error ? <span className={styles.fieldError}>{fieldState.error.message}</span> : null}
                  </div>
                )}
              />
            ) : null}

            <Controller
              control={form.control}
              name="newPassword"
              render={({ field, fieldState }) => (
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="reset-password">
                    Nova senha
                  </label>
                  <Input
                    id="reset-password"
                    type="password"
                    className={styles.input}
                    autoComplete="new-password"
                    required
                    minLength={PASSWORD_MIN_LENGTH}
                    value={field.value}
                    onChange={(_ev, data) => field.onChange(data.value)}
                    onBlur={field.onBlur}
                  />
                  {fieldState.error ? (
                    <span className={styles.fieldError}>{fieldState.error.message}</span>
                  ) : (
                    <span className={styles.hint}>Use pelo menos {PASSWORD_MIN_LENGTH} caracteres</span>
                  )}
                </div>
              )}
            />

            <Controller
              control={form.control}
              name="confirmPassword"
              render={({ field, fieldState }) => (
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="reset-password-confirm">
                    Confirmar nova senha
                  </label>
                  <Input
                    id="reset-password-confirm"
                    type="password"
                    className={styles.input}
                    autoComplete="new-password"
                    required
                    minLength={PASSWORD_MIN_LENGTH}
                    value={field.value}
                    onChange={(_ev, data) => field.onChange(data.value)}
                    onBlur={field.onBlur}
                  />
                  {fieldState.error ? <span className={styles.fieldError}>{fieldState.error.message}</span> : null}
                </div>
              )}
            />
          </div>

          {errorMessage ? (
            <div className={styles.errorBanner} role="alert">
              {errorMessage}
            </div>
          ) : null}

          <Button
            type="submit"
            appearance="primary"
            className={styles.submitButton}
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? 'Redefinindo...' : 'Salvar nova senha'}
          </Button>
        </form>
      )}

      <div className={styles.divider} />

      <div className={styles.footer}>
        <Link
          href="/login"
          onClick={(event) => {
            event.preventDefault();
            goToLogin();
          }}
        >
          Voltar para o login
        </Link>
      </div>
    </section>
  );
}
