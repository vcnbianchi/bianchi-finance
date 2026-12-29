import { Button, Input, Link, MessageBar, MessageBarBody, makeStyles } from '@fluentui/react-components';
import { PASSWORD_MIN_LENGTH } from '@bianchi-finance/shared';
import { type FormEvent, useState } from 'react';
import { registerAccount, resendVerificationEmail } from '../services/authClient';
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

export interface RegisterPageProps {
  registrationEnabled: boolean;
  onNavigateLogin: () => void;
}

export function RegisterPage({ registrationEnabled, onNavigateLogin }: RegisterPageProps) {
  const styles = useStyles();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setResendFeedback(null);
    setIsSubmitting(true);

    try {
      const response = await registerAccount(name, email, password);
      setVerificationMessage(response.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível concluir o cadastro com os dados informados.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    setErrorMessage(null);
    setResendFeedback(null);
    try {
      const result = await resendVerificationEmail(email);
      setResendFeedback(result.message);
    } catch (error) {
      setErrorMessage(resolveApiErrorMessage(error, 'Não foi possível reenviar o e-mail de verificação.'));
    } finally {
      setIsResending(false);
    }
  };

  if (!registrationEnabled) {
    return (
      <div className={styles.page}>
        <main className={styles.main}>
          <section className={styles.card} aria-label="Cadastro desabilitado">
            <div className={styles.header}>
              <h1 className={styles.title}>Cadastro fechado</h1>
              <span className={styles.subtitle}>O cadastro público está desabilitado nesta instância.</span>
            </div>
            <MessageBar intent="info">
              <MessageBarBody>Novas contas precisam ser criadas pelo administrador da instância.</MessageBarBody>
            </MessageBar>
            <Button appearance="primary" className={styles.submitButton} onClick={onNavigateLogin}>
              Voltar para o login
            </Button>
          </section>
        </main>
      </div>
    );
  }

  if (verificationMessage) {
    return (
      <div className={styles.page}>
        <main className={styles.main}>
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

            <Button appearance="primary" className={styles.submitButton} onClick={onNavigateLogin}>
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
        </main>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <section className={styles.card} aria-label="Criar conta">
          <div className={styles.header}>
            <h1 className={styles.title}>Criar conta</h1>
            <span className={styles.subtitle}>Preencha os campos abaixo</span>
          </div>

          <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
            <div className={styles.fields}>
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
                  value={name}
                  onChange={(_e, data) => setName(data.value)}
                />
              </div>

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
                  value={email}
                  onChange={(_e, data) => setEmail(data.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="register-password">
                  Senha
                </label>
                <Input
                  id="register-password"
                  type="password"
                  className={styles.input}
                  placeholder="Mínimo de 10 caracteres"
                  autoComplete="new-password"
                  required
                  minLength={PASSWORD_MIN_LENGTH}
                  value={password}
                  onChange={(_e, data) => setPassword(data.value)}
                />
                <span className={styles.hint}>Use pelo menos {PASSWORD_MIN_LENGTH} caracteres</span>
              </div>
            </div>

            {errorMessage ? (
              <div className={styles.errorBanner} role="alert">
                {errorMessage}
              </div>
            ) : null}

            <Button type="submit" appearance="primary" className={styles.submitButton} disabled={isSubmitting}>
              {isSubmitting ? 'Criando conta...' : 'Criar conta'}
            </Button>
          </form>

          <div className={styles.divider} />

          <div className={styles.footer}>
            <span>Já possui conta?</span>
            <Link
              href="/login"
              onClick={(event) => {
                event.preventDefault();
                onNavigateLogin();
              }}
            >
              Entrar
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
