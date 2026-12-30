import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { WeatherMoonRegular, WeatherSunnyRegular } from '@fluentui/react-icons';
import { useThemePreference } from '../providers/index.js';
import { BianchiFinanceLogo } from './BrandLogos.js';

const useStyles = makeStyles({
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
});

export function PublicHeaderBar() {
  const styles = useStyles();
  const { resolvedTheme, setPreference } = useThemePreference();

  return (
    <header className={styles.topBar}>
      <BianchiFinanceLogo variant={resolvedTheme} layout="compact" markSize={28} />
      <Button
        appearance="subtle"
        icon={resolvedTheme === 'dark' ? <WeatherSunnyRegular /> : <WeatherMoonRegular />}
        aria-label={resolvedTheme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
        onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
      />
    </header>
  );
}
