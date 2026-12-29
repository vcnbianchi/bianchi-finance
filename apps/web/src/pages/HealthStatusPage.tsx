import { Button, makeStyles, mergeClasses } from '@fluentui/react-components';
import { healthResponseSchema, type HealthResponse } from '@bianchi-finance/shared';
import { useCallback, useEffect, useState } from 'react';
import { parseApiResponse } from '../services/httpClient.js';
import { mapHealthToViewModel } from './healthStatusModel';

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
  pageTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '28px',
    fontWeight: 600,
    lineHeight: '36px',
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
    gap: '16px',
    flexWrap: 'wrap',
  },
  cardTitleGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  cardTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '18px',
    fontWeight: 600,
    lineHeight: '24px',
  },
  cardSubtitle: {
    color: '#616161',
    fontSize: '12px',
    fontWeight: 400,
    lineHeight: '16px',
  },
  refreshButton: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #D1D1D1',
    borderRadius: '4px',
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
    paddingTop: '7px',
    paddingBottom: '7px',
    paddingLeft: '14px',
    paddingRight: '14px',
    minHeight: '36px',
  },
  divider: {
    width: '100%',
    height: '1px',
    backgroundColor: '#EBEBEB',
    flexShrink: 0,
  },
  rows: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  row: {
    width: '100%',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    paddingTop: '14px',
    paddingBottom: '14px',
    paddingLeft: '16px',
    paddingRight: '16px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  },
  rowLabel: {
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  badge: {
    borderRadius: '4px',
    paddingTop: '4px',
    paddingBottom: '4px',
    paddingLeft: '10px',
    paddingRight: '10px',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
  },
  badgeSuccess: {
    backgroundColor: '#F1FAF1',
    border: '1px solid #9FD89F',
    color: '#107C10',
  },
  badgeDanger: {
    backgroundColor: '#FDF3F4',
    border: '1px solid #EEACB2',
    color: '#B10E1C',
  },
  footer: {
    width: '100%',
    paddingTop: '4px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerText: {
    color: '#616161',
    fontSize: '12px',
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

function RefreshIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"
        fill="#242424"
      />
    </svg>
  );
}

export function HealthStatusPage() {
  const styles = useStyles();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasRequestError, setHasRequestError] = useState(false);

  const fetchHealth = useCallback(async () => {
    setIsLoading(true);
    setHasRequestError(false);

    try {
      const response = await fetch('/health', {
        headers: { Accept: 'application/json' },
      });
      const raw: unknown = await response.json();
      const payload = parseApiResponse(healthResponseSchema, raw, { url: '/health', method: 'GET' });
      setHealth(payload);
    } catch {
      setHealth(null);
      setHasRequestError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  const vm = mapHealthToViewModel(health, isLoading, hasRequestError);

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <div className={styles.brand}>
          <div className={styles.brandMark}>
            <BrandIcon />
          </div>
          <span className={styles.brandTitle}>Bianchi Finance</span>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.column}>
          <h1 className={styles.pageTitle}>Status da Aplicação</h1>

          <section className={styles.card} aria-label="Serviços monitorados">
            <div className={styles.cardHeader}>
              <div className={styles.cardTitleGroup}>
                <h2 className={styles.cardTitle}>Serviços monitorados</h2>
                <span className={styles.cardSubtitle}>Verificação em tempo real dos serviços da Bianchi Finance</span>
              </div>

              <Button
                appearance="secondary"
                className={styles.refreshButton}
                icon={<RefreshIcon />}
                disabled={isLoading}
                onClick={() => void fetchHealth()}
              >
                Atualizar status
              </Button>
            </div>

            <div className={styles.divider} />

            <div className={styles.rows}>
              <div className={styles.row}>
                <span className={styles.rowLabel}>API Backend (bianchi-finance-api)</span>
                <span className={mergeClasses(styles.badge, vm.apiHealthy ? styles.badgeSuccess : styles.badgeDanger)}>
                  {vm.apiLabel}
                </span>
              </div>

              <div className={styles.row}>
                <span className={styles.rowLabel}>Banco de Dados (PostgreSQL)</span>
                <span className={mergeClasses(styles.badge, vm.dbHealthy ? styles.badgeSuccess : styles.badgeDanger)}>
                  {vm.dbLabel}
                </span>
              </div>

              <div className={styles.row}>
                <span className={styles.rowLabel}>Armazenamento de Documentos (S3 / MinIO)</span>
                <span
                  className={mergeClasses(styles.badge, vm.storageHealthy ? styles.badgeSuccess : styles.badgeDanger)}
                >
                  {vm.storageLabel}
                </span>
              </div>
            </div>

            <div className={styles.footer}>
              <span className={styles.footerText}>Última verificação: {vm.checkedAtLabel}</span>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
