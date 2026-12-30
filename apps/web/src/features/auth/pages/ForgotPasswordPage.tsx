import { forgotPasswordBodySchema } from '@bianchi-finance/shared';
import { Button, Input, Link, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { requestPasswordReset } from '../api/authApi.js';
import { useAuthCardStyles } from '../components/authCardStyles.js';
import { useAuthSession } from '../hooks/AuthSessionProvider.js';

type ForgotPasswordFormValues = z.infer<typeof forgotPasswordBodySchema>;

export function ForgotPasswordPage() {
  const styles = useAuthCardStyles();
  const navigate = useNavigate();
  const { authConfig, clearSessionNotice } = useAuthSession();

  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordBodySchema),
    defaultValues: { email: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const response = await requestPasswordReset(values.email);
      setSuccessMessage(response.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível solicitar a recuperação de senha.'));
    }
  });

  return (
    <section className={styles.card} aria-label="Recuperar senha">
      <div className={styles.header}>
        <h1 className={styles.title}>Recuperar senha</h1>
        <span className={styles.subtitle}>Informe seu e-mail para receber o link de redefinição</span>
      </div>

      {!authConfig.emailDeliveryConfigured ? (
        <MessageBar intent="warning">
          <MessageBarBody>
            O envio de e-mails não está habilitado nesta instância. Caso seja o administrador, utilize o comando CLI de
            redefinição de senha no servidor.
          </MessageBarBody>
        </MessageBar>
      ) : null}

      {successMessage ? (
        <MessageBar intent="success">
          <MessageBarBody>{successMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <form className={styles.form} onSubmit={(ev) => void onSubmit(ev)}>
        <Controller
          control={form.control}
          name="email"
          render={({ field, fieldState }) => (
            <div className={styles.field}>
              <label className={styles.label} htmlFor="forgot-email">
                E-mail
              </label>
              <Input
                id="forgot-email"
                type="email"
                className={styles.input}
                placeholder="voce@exemplo.com"
                autoComplete="email"
                required
                disabled={!authConfig.emailDeliveryConfigured}
                value={field.value}
                onChange={(_ev, data) => field.onChange(data.value)}
                onBlur={field.onBlur}
              />
              {fieldState.error ? <span className={styles.fieldError}>{fieldState.error.message}</span> : null}
            </div>
          )}
        />

        {errorMessage ? (
          <div className={styles.errorBanner} role="alert">
            {errorMessage}
          </div>
        ) : null}

        <Button
          type="submit"
          appearance="primary"
          className={styles.submitButton}
          disabled={form.formState.isSubmitting || !authConfig.emailDeliveryConfigured}
        >
          {form.formState.isSubmitting ? 'Enviando...' : 'Enviar link de recuperação'}
        </Button>
      </form>

      <div className={styles.divider} />

      <div className={styles.footer}>
        <Link
          href="/login"
          onClick={(event) => {
            event.preventDefault();
            clearSessionNotice();
            navigate('/login');
          }}
        >
          Voltar para o login
        </Link>
      </div>
    </section>
  );
}
