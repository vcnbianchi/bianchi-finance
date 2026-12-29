import { Button, Input, MessageBar, MessageBarBody, makeStyles } from '@fluentui/react-components';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { verifyEmailToken } from '../services/authClient';
import { resolveApiErrorMessage } from '../services/httpClient';

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    width: '100%',
    backgroundColor: '#FAFAFA',
    display: 'flex',
    flexDirection: 'column',
  },
  main: {
    width: '100%',
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: '48px',
    paddingLeft: '32px',
    paddingRight: '32px',
  },
  card: {
    width: '100%',
    maxWidth: '420px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.08), 0px 0px 2px rgba(0, 0, 0, 0.06)',
    padding: '32px',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  header: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  title: {
    margin: 0,
    color: '#242424',
    fontSize: '24px',
    fontWeight: 600,
    lineHeight: '32px',
  },
  subtitle: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  label: {
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  errorBanner: {
    backgroundColor: '#FDF3F4',
    border: '1px solid #EEACB2',
    borderRadius: '4px',
    color: '#B10E1C',
    fontSize: '13px',
    lineHeight: '18px',
    padding: '10px 12px',
  },
  submitButton: {
    width: '100%',
    height: '38px',
    borderRadius: '4px',
    fontSize: '14px',
    fontWeight: 600,
  },
});

export interface VerifyEmailPageProps {
  initialToken: string;
  onNavigateLogin: () => void;
}

export function VerifyEmailPage({ initialToken, onNavigateLogin }: VerifyEmailPageProps) {
  const styles = useStyles();
  const [token, setToken] = useState(initialToken);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const didAutoVerifyRef = useRef(false);

  useEffect(() => {
    if (!initialToken || didAutoVerifyRef.current) return;
    didAutoVerifyRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    verifyEmailToken(initialToken)
      .then((res) => {
        setSuccessMessage(res.message);
      })
      .catch((error) => {
        setErrorMessage(resolveApiErrorMessage(error, 'Link de verificação inválido ou expirado.'));
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }, [initialToken]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const res = await verifyEmailToken(token);
      setSuccessMessage(res.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Link de verificação inválido ou expirado.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <section className={styles.card} aria-label="Confirmar e-mail">
          <div className={styles.header}>
            <h1 className={styles.title}>Confirmar e-mail</h1>
            <span className={styles.subtitle}>Validação do endereço cadastrado</span>
          </div>

          {isSubmitting && !successMessage ? (
            <MessageBar intent="info">
              <MessageBarBody>Validando seu link de verificação...</MessageBarBody>
            </MessageBar>
          ) : null}

          {successMessage ? (
            <>
              <MessageBar intent="success">
                <MessageBarBody>{successMessage}</MessageBarBody>
              </MessageBar>
              <Button appearance="primary" className={styles.submitButton} onClick={onNavigateLogin}>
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
                <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="verify-token">
                      Código de verificação
                    </label>
                    <Input
                      id="verify-token"
                      type="text"
                      required
                      value={token}
                      onChange={(_e, data) => setToken(data.value)}
                    />
                  </div>
                  <Button type="submit" appearance="primary" className={styles.submitButton} disabled={isSubmitting}>
                    {isSubmitting ? 'Confirmando...' : 'Confirmar e-mail'}
                  </Button>
                </form>
              ) : null}

              <Button appearance="secondary" className={styles.submitButton} onClick={onNavigateLogin}>
                Voltar para o login
              </Button>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
