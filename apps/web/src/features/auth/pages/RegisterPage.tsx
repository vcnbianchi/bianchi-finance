import { PASSWORD_MIN_LENGTH, registerBodySchema } from '@bianchi-finance/shared';
import { Button, Input, Link, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { registerAccount, resendVerificationEmail } from '../api/authApi.js';
import { useAuthCardStyles } from '../components/authCardStyles.js';
import { useAuthSession } from '../hooks/AuthSessionProvider.js';

type RegisterFormValues = z.infer<typeof registerBodySchema>;

export function RegisterPage() {
  const styles = useAuthCardStyles();
  const navigate = useNavigate();
  const { authConfig, clearSessionNotice } = useAuthSession();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerBodySchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  function goToLogin() {
    clearSessionNotice();
    navigate('/login');
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setErrorMessage(null);
    setResendFeedback(null);

    try {
      const response = await registerAccount(values.name, values.email, values.password);
      setRegisteredEmail(values.email);
      setVerificationMessage(response.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível concluir o cadastro com os dados informados.'));
    }
  });

  async function handleResend() {
    setIsResending(true);
    setErrorMessage(null);
    setResendFeedback(null);
    try {
      const result = await resendVerificationEmail(registeredEmail);
      setResendFeedback(result.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível reenviar o e-mail de verificação.'));
    } finally {
      setIsResending(false);
    }
  }

  if (!authConfig.registrationEnabled) {
    return (
      <section className={styles.card} aria-label="Cadastro desabilitado">
        <div className={styles.header}>
          <h1 className={styles.title}>Cadastro fechado</h1>
          <span className={styles.subtitle}>O cadastro público está desabilitado nesta instância.</span>
        </div>
        <MessageBar intent="info">
          <MessageBarBody>Novas contas precisam ser criadas pelo administrador da instância.</MessageBarBody>
        </MessageBar>
        <Button appearance="primary" className={styles.submitButton} onClick={goToLogin}>
          Voltar para o login
        </Button>
      </section>
    );
  }

  if (verificationMessage) {
    return (
      <section className={styles.card} aria-label="Verifique seu e-mail">
        <div className={styles.header}>
          <h1 className={styles.title}>Verifique seu e-mail</h1>
          <span className={styles.subtitle}>Confirme seu endereço antes de entrar</span>
        </div>

        <MessageBar intent="success">
          <MessageBarBody>{verificationMessage}</MessageBarBody>
        </MessageBar>

        {resendFeedback ? (
          <MessageBar intent="info">
            <MessageBarBody>{resendFeedback}</MessageBarBody>
          </MessageBar>
        ) : null}

        {errorMessage ? (
          <div className={styles.errorBanner} role="alert">
            {errorMessage}
          </div>
        ) : null}

        <Button appearance="primary" className={styles.submitButton} onClick={goToLogin}>
          Ir para o login
        </Button>

        <Button
          type="button"
          appearance="secondary"
          className={styles.submitButton}
          disabled={isResending}
          onClick={() => void handleResend()}
        >
          {isResending ? 'Reenviando...' : 'Reenviar e-mail de verificação'}
        </Button>
      </section>
    );
  }

  return (
    <section className={styles.card} aria-label="Criar conta">
      <div className={styles.header}>
        <h1 className={styles.title}>Criar conta</h1>
        <span className={styles.subtitle}>Preencha os campos abaixo</span>
      </div>

      <form className={styles.form} onSubmit={(ev) => void onSubmit(ev)}>
        <div className={styles.fields}>
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="register-name">
                  Nome completo
                </label>
                <Input
                  id="register-name"
                  type="text"
                  className={styles.input}
                  placeholder="Seu nome"
                  autoComplete="name"
                  required
                  minLength={2}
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
            name="email"
            render={({ field, fieldState }) => (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="register-email">
                  E-mail
                </label>
                <Input
                  id="register-email"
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
                <label className={styles.label} htmlFor="register-password">
                  Senha
                </label>
                <Input
                  id="register-password"
                  type="password"
                  className={styles.input}
                  placeholder={`Mínimo de ${PASSWORD_MIN_LENGTH} caracteres`}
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
          {form.formState.isSubmitting ? 'Criando conta...' : 'Criar conta'}
        </Button>
      </form>

      <div className={styles.divider} />

      <div className={styles.footer}>
        <span>Já possui conta?</span>
        <Link
          href="/login"
          onClick={(event) => {
            event.preventDefault();
            goToLogin();
          }}
        >
          Entrar
        </Link>
      </div>
    </section>
  );
}
