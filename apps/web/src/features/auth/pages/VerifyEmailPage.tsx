import { verifyEmailBodySchema } from '@bianchi-finance/shared';
import { Button, Input, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { verifyEmailToken } from '../api/authApi.js';
import { useAuthCardStyles } from '../components/authCardStyles.js';
import { useAuthSession } from '../hooks/AuthSessionProvider.js';

type VerifyEmailFormValues = z.infer<typeof verifyEmailBodySchema>;

export function VerifyEmailPage() {
  const styles = useAuthCardStyles();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clearSessionNotice } = useAuthSession();

  const initialToken = searchParams.get('token') ?? '';
  const [isAutoVerifying, setIsAutoVerifying] = useState(Boolean(initialToken));
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const didAutoVerifyRef = useRef(false);

  const form = useForm<VerifyEmailFormValues>({
    resolver: zodResolver(verifyEmailBodySchema),
    defaultValues: { token: initialToken },
  });

  function goToLogin() {
    clearSessionNotice();
    navigate('/login');
  }

  useEffect(() => {
    if (!initialToken || didAutoVerifyRef.current) return;
    didAutoVerifyRef.current = true;
    setIsAutoVerifying(true);
    setErrorMessage(null);

    verifyEmailToken(initialToken)
      .then((res) => {
        setSuccessMessage(res.message);
      })
      .catch((error) => {
        setErrorMessage(resolveApiErrorMessage(error, 'Link de verificação inválido ou expirado.'));
      })
      .finally(() => {
        setIsAutoVerifying(false);
      });
  }, [initialToken]);

  const onSubmit = form.handleSubmit(async (values) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await verifyEmailToken(values.token);
      setSuccessMessage(res.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Link de verificação inválido ou expirado.'));
    }
  });

  const isBusy = isAutoVerifying || form.formState.isSubmitting;

  return (
    <section className={styles.card} aria-label="Confirmar e-mail">
      <div className={styles.header}>
        <h1 className={styles.title}>Confirmar e-mail</h1>
        <span className={styles.subtitle}>Validação do endereço cadastrado</span>
      </div>

      {isBusy && !successMessage ? (
        <MessageBar intent="info">
          <MessageBarBody>Validando seu link de verificação...</MessageBarBody>
        </MessageBar>
      ) : null}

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
        <>
          {errorMessage ? (
            <div className={styles.errorBanner} role="alert">
              {errorMessage}
            </div>
          ) : null}

          {!initialToken || errorMessage ? (
            <form className={styles.form} onSubmit={(ev) => void onSubmit(ev)}>
              <Controller
                control={form.control}
                name="token"
                render={({ field, fieldState }) => (
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="verify-token">
                      Código de verificação
                    </label>
                    <Input
                      id="verify-token"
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
              <Button type="submit" appearance="primary" className={styles.submitButton} disabled={isBusy}>
                {isBusy ? 'Confirmando...' : 'Confirmar e-mail'}
              </Button>
            </form>
          ) : null}

          <Button appearance="secondary" className={styles.submitButton} onClick={goToLogin}>
            Voltar para o login
          </Button>
        </>
      )}
    </section>
  );
}
