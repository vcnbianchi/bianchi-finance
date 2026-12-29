import { Button, Input, Link, MessageBar, MessageBarBody, makeStyles } from '@fluentui/react-components';
import { type FormEvent, useState } from 'react';
import { requestPasswordReset } from '../services/authClient';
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

export interface ForgotPasswordPageProps {
  emailDeliveryConfigured: boolean;
  onNavigateLogin: () => void;
}

export function ForgotPasswordPage({ emailDeliveryConfigured, onNavigateLogin }: ForgotPasswordPageProps) {
  const styles = useStyles();
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const response = await requestPasswordReset(email);
      setSuccessMessage(response.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível solicitar a recuperação de senha.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <section className={styles.card} aria-label="Recuperar senha">
          <div className={styles.header}>
            <h1 className={styles.title}>Recuperar senha</h1>
            <span className={styles.subtitle}>Informe seu e-mail para receber o link de redefinição</span>
          </div>

          {!emailDeliveryConfigured ? (
            <MessageBar intent="warning">
              <MessageBarBody>
                O envio de e-mails não está habilitado nesta instância. Caso seja o administrador, utilize o comando CLI
                de redefinição de senha no servidor.
              </MessageBarBody>
            </MessageBar>
          ) : null}

          {successMessage ? (
            <MessageBar intent="success">
              <MessageBarBody>{successMessage}</MessageBarBody>
            </MessageBar>
          ) : null}

          <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="forgot-email">
                E-mail
              </label>
              <Input
                id="forgot-email"
                type="email"
                placeholder="voce@exemplo.com"
                autoComplete="email"
                required
                disabled={!emailDeliveryConfigured}
                value={email}
                onChange={(_e, data) => setEmail(data.value)}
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
              disabled={isSubmitting || !emailDeliveryConfigured}
            >
              {isSubmitting ? 'Enviando...' : 'Enviar link de recuperação'}
            </Button>
          </form>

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
