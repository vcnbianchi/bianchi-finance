import { Button, makeStyles } from '@fluentui/react-components';
import { CheckmarkCircleFilled, OpenRegular } from '@fluentui/react-icons';

const useStyles = makeStyles({
  pageHeader: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  pageTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '24px',
    fontWeight: 600,
    lineHeight: '32px',
  },
  pageSubtitle: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  quickAccessCard: {
    width: '100%',
    maxWidth: '720px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    paddingTop: '16px',
    paddingBottom: '16px',
    paddingLeft: '20px',
    paddingRight: '20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '16px',
    flexWrap: 'wrap',
  },
  cardLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0,
  },
  statusIconBox: {
    width: '36px',
    height: '36px',
    borderRadius: '8px',
    backgroundColor: '#F1FAF1',
    border: '1px solid #9FD89F',
    color: '#107C10',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '18px',
    flexShrink: 0,
  },
  cardInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  cardTitle: {
    color: '#242424',
    fontSize: '15px',
    fontWeight: 600,
    lineHeight: '18px',
  },
  cardSubtitle: {
    color: '#616161',
    fontSize: '12px',
    lineHeight: '16px',
  },
  actionButton: {
    height: '34px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 600,
    flexShrink: 0,
  },
});

interface SupportPageProps {
  onNavigate: (path: string) => void;
}

export function SupportPage({ onNavigate }: SupportPageProps) {
  const styles = useStyles();

  return (
    <>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>Suporte</h1>
        <span className={styles.pageSubtitle}>
          Diagnóstico técnico e recursos de apoio do Bianchi Finance.
        </span>
      </div>

      <section className={styles.quickAccessCard} aria-label="Acesso rápido ao status">
        <div className={styles.cardLeft}>
          <span className={styles.statusIconBox} aria-hidden="true">
            <CheckmarkCircleFilled />
          </span>
          <div className={styles.cardInfo}>
            <span className={styles.cardTitle}>Status da Aplicação</span>
            <span className={styles.cardSubtitle}>
              Acesso rápido à verificação em tempo real da API e Banco de Dados
            </span>
          </div>
        </div>

        <Button
          appearance="primary"
          icon={<OpenRegular />}
          className={styles.actionButton}
          onClick={() => onNavigate('/health')}
        >
          Abrir status
        </Button>
      </section>
    </>
  );
}
