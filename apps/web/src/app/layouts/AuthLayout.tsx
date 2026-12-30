import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { WeatherMoonRegular, WeatherSunnyRegular } from '@fluentui/react-icons';
import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { useThemePreference } from '../../shared/providers/index.js';
import { BianchiFinanceLogo, LoadingState } from '../../shared/ui/index.js';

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
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    flexShrink: 0,
  },
  main: {
    flex: 1,
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXXL,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
  },
});

export function AuthLayout() {
  const styles = useStyles();
  const { resolvedTheme, setPreference } = useThemePreference();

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
        <Suspense fallback={<LoadingState label="Carregando..." />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
