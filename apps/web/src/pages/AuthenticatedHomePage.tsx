import type { AuthUser } from '@bianchi-finance/shared';
import { Button, makeStyles } from '@fluentui/react-components';
import { ArrowSwapFilled, BuildingBankFilled, PaymentFilled, TagFilled } from '@fluentui/react-icons';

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
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: '16px',
    width: '100%',
  },
  featureCard: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: '16px',
  },
  cardTop: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  cardTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  iconBadge: {
    width: '32px',
    height: '32px',
    borderRadius: '6px',
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '18px',
    flexShrink: 0,
  },
  cardTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '15px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  cardDescription: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  cardAction: {
    height: '34px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 600,
  },
});

interface AuthenticatedHomePageProps {
  user: AuthUser;
  onNavigate: (path: string) => void;
}

export function AuthenticatedHomePage({ user, onNavigate }: AuthenticatedHomePageProps) {
  const styles = useStyles();

  return (
    <>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>Olá, {user.name}</h1>
        <span className={styles.pageSubtitle}>
          Organize sua estrutura financeira para registrar e acompanhar suas transações.
        </span>
      </div>

      <div className={styles.cardsGrid}>
        <section className={styles.featureCard}>
          <div className={styles.cardTop}>
            <div className={styles.cardTitleRow}>
              <span className={styles.iconBadge} aria-hidden="true">
                <ArrowSwapFilled />
              </span>
              <h2 className={styles.cardTitle}>Transações</h2>
            </div>
            <span className={styles.cardDescription}>
              Lance receitas, despesas, transferências e pagamentos de fatura com filtros combinados.
            </span>
          </div>
          <div>
            <Button
              appearance="primary"
              className={styles.cardAction}
              onClick={() => onNavigate('/transactions')}
            >
              Ver transações
            </Button>
          </div>
        </section>

        <section className={styles.featureCard}>
          <div className={styles.cardTop}>
            <div className={styles.cardTitleRow}>
              <span className={styles.iconBadge} aria-hidden="true">
                <BuildingBankFilled />
              </span>
              <h2 className={styles.cardTitle}>Contas Financeiras</h2>
            </div>
            <span className={styles.cardDescription}>
              Cadastre bancos, agência, conta, dígito e saldo inicial em reais.
            </span>
          </div>
          <div>
            <Button
              appearance="primary"
              className={styles.cardAction}
              onClick={() => onNavigate('/accounts')}
            >
              Gerenciar contas
            </Button>
          </div>
        </section>

        <section className={styles.featureCard}>
          <div className={styles.cardTop}>
            <div className={styles.cardTitleRow}>
              <span className={styles.iconBadge} aria-hidden="true">
                <PaymentFilled />
              </span>
              <h2 className={styles.cardTitle}>Cartões de Crédito</h2>
            </div>
            <span className={styles.cardDescription}>
              Configure bandeiras, fechamento, vencimento e consulte faturas abertas.
            </span>
          </div>
          <div>
            <Button
              appearance="primary"
              className={styles.cardAction}
              onClick={() => onNavigate('/credit-cards')}
            >
              Gerenciar cartões
            </Button>
          </div>
        </section>

        <section className={styles.featureCard}>
          <div className={styles.cardTop}>
            <div className={styles.cardTitleRow}>
              <span className={styles.iconBadge} aria-hidden="true">
                <TagFilled />
              </span>
              <h2 className={styles.cardTitle}>Categorias</h2>
            </div>
            <span className={styles.cardDescription}>
              Personalize suas categorias padrão ou crie novas para receitas e despesas.
            </span>
          </div>
          <div>
            <Button
              appearance="primary"
              className={styles.cardAction}
              onClick={() => onNavigate('/categories')}
            >
              Gerenciar categorias
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
