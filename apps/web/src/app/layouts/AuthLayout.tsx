import { makeStyles, tokens } from '@fluentui/react-components';
import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { LoadingState, PublicHeaderBar } from '../../shared/ui/index.js';

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    width: '100%',
    backgroundColor: tokens.colorNeutralBackground2,
    display: 'flex',
    flexDirection: 'column',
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

  return (
    <div className={styles.page}>
      <PublicHeaderBar />
      <main className={styles.main}>
        <Suspense fallback={<LoadingState label="Carregando..." />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
