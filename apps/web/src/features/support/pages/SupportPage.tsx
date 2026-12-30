import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { CheckmarkCircleFilled, OpenRegular } from '@fluentui/react-icons';
import { useNavigate } from 'react-router';
import { PageHeader, SectionCard } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  cardMaxWidth: {
    maxWidth: '720px',
  },
  quickAccessRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
    flexWrap: 'wrap',
  },
  cardLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  statusIconBox: {
    width: '36px',
    height: '36px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorStatusSuccessBackground1,
    border: `1px solid ${tokens.colorStatusSuccessBorder1}`,
    color: tokens.colorStatusSuccessForeground1,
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
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
  },
  cardSubtitle: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});

export function SupportPage() {
  const styles = useStyles();
  const navigate = useNavigate();

  return (
    <>
      <PageHeader title="Suporte" subtitle="Diagnóstico técnico e recursos de apoio do Bianchi Finance." />

      <SectionCard ariaLabel="Acesso rápido ao status" className={styles.cardMaxWidth}>
        <div className={styles.quickAccessRow}>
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

          <Button appearance="primary" icon={<OpenRegular />} onClick={() => navigate('/health')}>
            Abrir status
          </Button>
        </div>
      </SectionCard>
    </>
  );
}
