import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { ArrowClockwiseRegular, WeatherMoonRegular, WeatherSunnyRegular } from '@fluentui/react-icons';
import { useThemePreference } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { BianchiFinanceLogo, SectionCard, StatusBadge } from '../../../shared/ui/index.js';
import { useHealthStatusQuery } from '../hooks/useHealthStatusQuery.js';
import { mapHealthToViewModel } from '../model/healthStatusModel.js';

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    width: '100%',
    backgroundColor: tokens.colorNeutralBackground2,
    display: 'flex',
    flexDirection: 'column',
  },
  topBar: {
    height: '56px',
    width: '100%',
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    flexShrink: 0,
  },
  main: {
    width: '100%',
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: '48px',
    paddingBottom: '48px',
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
  },
  column: {
    width: '100%',
    maxWidth: '720px',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXL,
  },
  pageTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero700,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightHero700,
  },
  rows: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  rowLabel: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
  },
  footer: {
    width: '100%',
    paddingTop: tokens.spacingVerticalXXS,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});

export function HealthStatusPage() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { resolvedTheme, setPreference } = useThemePreference();
  const healthQuery = useHealthStatusQuery();

  const vm = mapHealthToViewModel(
    healthQuery.data ?? null,
    healthQuery.isPending || healthQuery.isFetching,
    healthQuery.isError,
  );

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <BianchiFinanceLogo variant={resolvedTheme} layout="compact" markSize={28} />
        <Button
          appearance="subtle"
          icon={resolvedTheme === 'dark' ? <WeatherSunnyRegular /> : <WeatherMoonRegular />}
          aria-label={resolvedTheme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
          onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
        />
      </header>

      <main className={styles.main}>
        <div className={styles.column}>
          <h1 className={styles.pageTitle}>Status da Aplicação</h1>

          <SectionCard
            title="Serviços monitorados"
            subtitle="Verificação em tempo real dos serviços da Bianchi Finance"
            ariaLabel="Serviços monitorados"
            actions={
              <Button
                appearance="secondary"
                icon={<ArrowClockwiseRegular />}
                disabled={healthQuery.isFetching}
                onClick={() => void healthQuery.refetch()}
              >
                Atualizar status
              </Button>
            }
          >
            <div className={sharedStyles.divider} />

            <div className={styles.rows}>
              <div className={sharedStyles.rowItem}>
                <span className={styles.rowLabel}>API Backend (bianchi-finance-api)</span>
                <StatusBadge tone={vm.apiHealthy ? 'success' : 'danger'}>{vm.apiLabel}</StatusBadge>
              </div>

              <div className={sharedStyles.rowItem}>
                <span className={styles.rowLabel}>Banco de Dados (PostgreSQL)</span>
                <StatusBadge tone={vm.dbHealthy ? 'success' : 'danger'}>{vm.dbLabel}</StatusBadge>
              </div>

              <div className={sharedStyles.rowItem}>
                <span className={styles.rowLabel}>Armazenamento de Documentos (S3 / MinIO)</span>
                <StatusBadge tone={vm.storageHealthy ? 'success' : 'danger'}>{vm.storageLabel}</StatusBadge>
              </div>
            </div>

            <div className={styles.footer}>
              <span className={sharedStyles.rowMeta}>Última verificação: {vm.checkedAtLabel}</span>
            </div>
          </SectionCard>
        </div>
      </main>
    </div>
  );
}
