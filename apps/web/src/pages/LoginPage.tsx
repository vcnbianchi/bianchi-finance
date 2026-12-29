import { Button, Input, Link, MessageBar, MessageBarBody, makeStyles } from '@fluentui/react-components';
import { API_ERROR_CODES, type AuthSessionResponse } from '@bianchi-finance/shared';
import { type FormEvent, useState } from 'react';
import { loginWithPassword, resendVerificationEmail } from '../services/authClient';
import { ApiError, resolveApiErrorMessage } from '../services/httpClient';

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
    gap: '20px',
    width: '100%',
  },
  fields: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    width: '100%',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    width: '100%',
  },
  labelRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  label: {
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  input: {
    width: '100%',
  },
  errorBanner: {
    backgroundColor: '#FDF3F4',
    border: '1px solid #EEACB2',
    borderRadius: '4px',
    color: '#B10E1C',
    fontSize: '13px',
    lineHeight: '18px',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '12px',
    paddingRight: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  submitButton: {
    width: '100%',
    height: '38px',
    borderRadius: '4px',
    fontSize: '14px',
    fontWeight: 600,
  },
  divider: {
    width: '100%',
    height: '1px',
    backgroundColor: '#EBEBEB',
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    fontSize: '13px',
    lineHeight: '18px',
    color: '#616161',
  },
});

export interface LoginPageProps {
  sessionNotice?: string | null;
  registrationEnabled: boolean;
  emailDeliveryConfigured: boolean;
  onSuccess: (session: AuthSessionResponse) => void;
  onNavigateRegister: () => void;
  onNavigateForgotPassword: () => void;
}

export function LoginPage({
  sessionNotice,
  registrationEnabled,
  emailDeliveryConfigured,
  onSuccess,
  onNavigateRegister,
  onNavigateForgotPassword,
}: LoginPageProps) {
  const styles = useStyles();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setResendStatus(null);
    setNeedsVerification(false);
    setIsSubmitting(true);

    try {
      const session = await loginWithPassword(email, password);
      onSuccess(session);
    } catch (error) {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.EMAIL_NOT_VERIFIED)) {
        setNeedsVerification(true);
      }
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível entrar agora. Tente novamente.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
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
  };

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <section className={styles.card} aria-label="Entrar">
          <div className={styles.header}>
            <h1 className={styles.title}>Entrar</h1>
            <span className={styles.subtitle}>Acesse sua conta</span>
          </div>

          {sessionNotice && (
            <MessageBar intent="warning">
              <MessageBarBody>{sessionNotice}</MessageBarBody>
            </MessageBar>
          )}

          {resendStatus && (
            <MessageBar intent="success">
              <MessageBarBody>{resendStatus}</MessageBarBody>
            </MessageBar>
          )}

          <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
            <div className={styles.fields}>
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
                  value={email}
                  onChange={(_e, data) => setEmail(data.value)}
                />
              </div>

              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="login-password">
                    Senha
                  </label>
                  {emailDeliveryConfigured ? (
                    <Link
                      href="/forgot-password"
                      onClick={(event) => {
                        event.preventDefault();
                        onNavigateForgotPassword();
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
                  value={password}
                  onChange={(_e, data) => setPassword(data.value)}
                />
              </div>
            </div>

            {errorMessage ? (
              <div className={styles.errorBanner} role="alert">
                <span>{errorMessage}</span>
                {needsVerification && emailDeliveryConfigured ? (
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

            <Button type="submit" appearance="primary" className={styles.submitButton} disabled={isSubmitting}>
              {isSubmitting ? 'Entrando...' : 'Entrar'}
            </Button>
          </form>

          {registrationEnabled ? (
            <>
              <div className={styles.divider} />

              <div className={styles.footer}>
                <span>Ainda não tem conta?</span>
                <Link
                  href="/register"
                  onClick={(event) => {
                    event.preventDefault();
                    onNavigateRegister();
                  }}
                >
                  Criar conta
                </Link>
              </div>
            </>
          ) : null}
        </section>
      </main>
    </div>
  );
}
