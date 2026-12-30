import { API_ERROR_CODES, loginBodySchema } from '@bianchi-finance/shared';
import { Button, Input, Link, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { ApiError, resolveApiErrorMessage } from '../../../shared/api/index.js';
import { loginWithPassword, resendVerificationEmail } from '../api/authApi.js';
import { useAuthCardStyles } from '../components/authCardStyles.js';
import { useAuthSession } from '../hooks/AuthSessionProvider.js';

type LoginFormValues = z.infer<typeof loginBodySchema>;

export function LoginPage() {
  const styles = useAuthCardStyles();
  const navigate = useNavigate();
  const { authConfig, sessionNotice, clearSessionNotice, setAuthenticatedSession } = useAuthSession();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginBodySchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setErrorMessage(null);
    setResendStatus(null);
    setNeedsVerification(false);

    try {
      const session = await loginWithPassword(values.email, values.password);
      setAuthenticatedSession(session);
    } catch (error) {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.EMAIL_NOT_VERIFIED)) {
        setNeedsVerification(true);
      }
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível entrar agora. Tente novamente.'));
    }
  });

  async function handleResendVerification() {
    const email = form.getValues('email');
    setIsResending(true);
    setResendStatus(null);
    try {
      const result = await resendVerificationEmail(email);
      setResendStatus(result.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível reenviar o e-mail de verificação.'));
    } finally {
      setIsResending(false);
    }
  }

  return (
    <section className={styles.card} aria-label="Entrar">
      <div className={styles.header}>
        <h1 className={styles.title}>Entrar</h1>
        <span className={styles.subtitle}>Acesse sua conta</span>
      </div>

      {sessionNotice ? (
        <MessageBar intent="warning">
          <MessageBarBody>{sessionNotice}</MessageBarBody>
        </MessageBar>
      ) : null}

      {resendStatus ? (
        <MessageBar intent="success">
          <MessageBarBody>{resendStatus}</MessageBarBody>
        </MessageBar>
      ) : null}

      <form className={styles.form} onSubmit={(ev) => void onSubmit(ev)}>
        <div className={styles.fields}>
          <Controller
            control={form.control}
            name="email"
            render={({ field, fieldState }) => (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="login-email">
                  E-mail
                </label>
                <Input
                  id="login-email"
                  type="email"
                  className={styles.input}
                  placeholder="voce@exemplo.com"
                  autoComplete="email"
                  required
                  value={field.value}
                  onChange={(_ev, data) => field.onChange(data.value)}
                  onBlur={field.onBlur}
                />
                {fieldState.error ? <span className={styles.fieldError}>{fieldState.error.message}</span> : null}
              </div>
            )}
          />

          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="login-password">
                    Senha
                  </label>
                  {authConfig.emailDeliveryConfigured ? (
                    <Link
                      href="/forgot-password"
                      onClick={(event) => {
                        event.preventDefault();
                        clearSessionNotice();
                        navigate('/forgot-password');
                      }}
                    >
                      Esqueci minha senha
                    </Link>
                  ) : null}
                </div>
                <Input
                  id="login-password"
                  type="password"
                  className={styles.input}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  required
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
            <span>{errorMessage}</span>
            {needsVerification && authConfig.emailDeliveryConfigured ? (
              <Button
                type="button"
                appearance="secondary"
                size="small"
                disabled={isResending}
                onClick={() => void handleResendVerification()}
              >
                {isResending ? 'Reenviando...' : 'Reenviar e-mail de verificação'}
              </Button>
            ) : null}
          </div>
        ) : null}

        <Button
          type="submit"
          appearance="primary"
          className={styles.submitButton}
          disabled={form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>

      {authConfig.registrationEnabled ? (
        <>
          <div className={styles.divider} />

          <div className={styles.footer}>
            <span>Ainda não tem conta?</span>
            <Link
              href="/register"
              onClick={(event) => {
                event.preventDefault();
                clearSessionNotice();
                navigate('/register');
              }}
            >
              Criar conta
            </Link>
          </div>
        </>
      ) : null}
    </section>
  );
}
