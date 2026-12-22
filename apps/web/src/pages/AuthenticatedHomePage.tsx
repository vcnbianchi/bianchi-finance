import { Button, Link, makeStyles } from '@fluentui/react-components';
import type { AuthUser } from '@bianchi-finance/shared';
import { useState } from 'react';

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    width: '100%',
    backgroundColor: '#FAFAFA',
    display: 'flex',
    flexDirection: 'column',
  },
  topBar: {
    height: '56px',
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderBottom: '1px solid #E0E0E0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: '32px',
    paddingRight: '32px',
    flexShrink: 0,
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  brandMark: {
    width: '32px',
    height: '32px',
    borderRadius: '6px',
    backgroundColor: '#0F6CBD',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandTitle: {
    color: '#242424',
    fontSize: '16px',
    fontWeight: 600,
    lineHeight: '22px',
  },
  userActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
  },
  userName: {
    color: '#424242',
    fontSize: '14px',
    lineHeight: '20px',
  },
  logoutButton: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #D1D1D1',
    borderRadius: '4px',
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
    paddingTop: '6px',
    paddingBottom: '6px',
    paddingLeft: '14px',
    paddingRight: '14px',
  },
  main: {
    width: '100%',
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: '64px',
    paddingBottom: '64px',
    paddingLeft: '32px',
    paddingRight: '32px',
  },
  column: {
    width: '100%',
    maxWidth: '720px',
    display: 'flex',
    flexDirection: 'column',
    gap: '24px',
  },
  greetingGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  greeting: {
    margin: 0,
    color: '#242424',
    fontSize: '28px',
    fontWeight: 600,
    lineHeight: '36px',
  },
  subtitle: {
    color: '#616161',
    fontSize: '14px',
    lineHeight: '20px',
  },
  card: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.08), 0px 0px 2px rgba(0, 0, 0, 0.06)',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  cardHeader: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '18px',
    fontWeight: 600,
    lineHeight: '24px',
  },
  badgeSuccess: {
    backgroundColor: '#F1FAF1',
    border: '1px solid #9FD89F',
    borderRadius: '4px',
    color: '#107C10',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
    paddingTop: '4px',
    paddingBottom: '4px',
    paddingLeft: '10px',
    paddingRight: '10px',
  },
  divider: {
    width: '100%',
    height: '1px',
    backgroundColor: '#EBEBEB',
  },
  rows: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    width: '100%',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    paddingTop: '12px',
    paddingBottom: '12px',
    paddingLeft: '16px',
    paddingRight: '16px',
  },
  rowKey: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  rowValue: {
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: '4px',
  },
  footerMeta: {
    color: '#616161',
    fontSize: '12px',
    lineHeight: '16px',
  },
  healthLink: {
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
  },
});

function BrandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16v10H4V7zm2 2v6h12V9H6zm6 1.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z" fill="#FFFFFF" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5-5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"
        fill="#242424"
      />
    </svg>
  );
}

export interface AuthenticatedHomePageProps {
  user: AuthUser;
  onLogout: () => Promise<void>;
  onNavigateHealth: () => void;
}

export function AuthenticatedHomePage({
  user,
  onLogout,
  onNavigateHealth,
}: AuthenticatedHomePageProps) {
  const styles = useStyles();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogoutClick = async () => {
    setIsLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <div className={styles.brand}>
          <div className={styles.brandMark}>
            <BrandIcon />
          </div>
          <span className={styles.brandTitle}>Bianchi Finance</span>
        </div>

        <div className={styles.userActions}>
          <span className={styles.userName}>{user.name}</span>
          <Button
            appearance="secondary"
            className={styles.logoutButton}
            icon={<LogoutIcon />}
            disabled={isLoggingOut}
            onClick={() => void handleLogoutClick()}
          >
            {isLoggingOut ? 'Saindo...' : 'Sair'}
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.column}>
          <div className={styles.greetingGroup}>
            <h1 className={styles.greeting}>Olá, {user.name}</h1>
            <span className={styles.subtitle}>
              Sua sessão está ativa e seus dados permanecem isolados por padrão.
            </span>
          </div>

          <section className={styles.card} aria-label="Sessão atual">
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Sessão atual</h2>
              <span className={styles.badgeSuccess}>Autenticado</span>
            </div>

            <div className={styles.divider} />

            <div className={styles.rows}>
              <div className={styles.row}>
                <span className={styles.rowKey}>Nome</span>
                <span className={styles.rowValue}>{user.name}</span>
              </div>
              <div className={styles.row}>
                <span className={styles.rowKey}>E-mail</span>
                <span className={styles.rowValue}>{user.email}</span>
              </div>
            </div>

            <div className={styles.footer}>
              <span className={styles.footerMeta}>Moeda padrão: BRL · pt-BR</span>
              <Link
                href="/health"
                className={styles.healthLink}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigateHealth();
                }}
              >
                Ver status da aplicação
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
