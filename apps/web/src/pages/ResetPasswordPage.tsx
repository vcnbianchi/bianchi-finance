import { Button, Input, Link, MessageBar, MessageBarBody, makeStyles } from '@fluentui/react-components';
import { PASSWORD_MIN_LENGTH } from '@bianchi-finance/shared';
import { type FormEvent, useState } from 'react';
import { resetPasswordWithToken } from '../services/authClient';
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
  hint: {
    color: '#616161',
    fontSize: '12px',
    lineHeight: '16px',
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

export interface ResetPasswordPageProps {
  initialToken: string;
  onNavigateLogin: () => void;
}

export function ResetPasswordPage({ initialToken, onNavigateLogin }: ResetPasswordPageProps) {
  const styles = useStyles();
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (newPassword !== confirmPassword) {
      setErrorMessage('As senhas informadas não coincidem.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await resetPasswordWithToken(token, newPassword);
      setSuccessMessage(response.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível redefinir sua senha.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <main className={styles.main}>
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
              <Button appearance="primary" className={styles.submitButton} onClick={onNavigateLogin}>
                Ir para o login
              </Button>
            </>
          ) : (
            <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
              {!initialToken ? (
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="reset-token">
                    Código de redefinição
                  </label>
                  <Input
                    id="reset-token"
                    type="text"
                    required
                    value={token}
                    onChange={(_e, data) => setToken(data.value)}
                  />
                </div>
              ) : null}

              <div className={styles.field}>
                <label className={styles.label} htmlFor="reset-password">
                  Nova senha
                </label>
                <Input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={PASSWORD_MIN_LENGTH}
                  value={newPassword}
                  onChange={(_e, data) => setNewPassword(data.value)}
                />
                <span className={styles.hint}>Use pelo menos {PASSWORD_MIN_LENGTH} caracteres</span>
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="reset-password-confirm">
                  Confirmar nova senha
                </label>
                <Input
                  id="reset-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={PASSWORD_MIN_LENGTH}
                  value={confirmPassword}
                  onChange={(_e, data) => setConfirmPassword(data.value)}
                />
              </div>

              {errorMessage ? (
                <div className={styles.errorBanner} role="alert">
                  {errorMessage}
                </div>
              ) : null}

              <Button type="submit" appearance="primary" className={styles.submitButton} disabled={isSubmitting}>
                {isSubmitting ? 'Redefinindo...' : 'Salvar nova senha'}
              </Button>
            </form>
          )}

          <div className={styles.divider} />

          <div className={styles.footer}>
            <Link
              href="/login"
              onClick={(event) => {
                event.preventDefault();
                onNavigateLogin();
              }}
            >
              Voltar para o login
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
