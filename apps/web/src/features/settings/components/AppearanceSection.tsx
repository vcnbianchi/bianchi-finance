import { Radio, RadioGroup, makeStyles, tokens } from '@fluentui/react-components';
import { DesktopRegular, WeatherMoonRegular, WeatherSunnyRegular } from '@fluentui/react-icons';
import { useThemePreference, type ThemePreference } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { SectionCard } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  optionContent: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  optionDescription: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  radioStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
});

export function AppearanceSection() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { preference, resolvedTheme, setPreference } = useThemePreference();

  return (
    <SectionCard
      title="Aparência"
      subtitle="Escolha como o Bianchi Finance deve ser exibido neste navegador."
      ariaLabel="Preferências de aparência"
    >
      <div className={sharedStyles.divider} />

      <RadioGroup
        aria-label="Tema da interface"
        value={preference}
        className={styles.radioStack}
        onChange={(_ev, data) => setPreference(data.value as ThemePreference)}
      >
        <Radio
          value="light"
          label={
            <span className={styles.optionContent}>
              <WeatherSunnyRegular />
              <span>Claro</span>
            </span>
          }
        />
        <Radio
          value="dark"
          label={
            <span className={styles.optionContent}>
              <WeatherMoonRegular />
              <span>Escuro</span>
            </span>
          }
        />
        <Radio
          value="system"
          label={
            <span className={styles.optionContent}>
              <DesktopRegular />
              <span>Seguir preferência do sistema</span>
            </span>
          }
        />
      </RadioGroup>

      <span className={styles.optionDescription}>
        Tema ativo neste momento: <strong>{resolvedTheme === 'dark' ? 'Escuro' : 'Claro'}</strong>. A preferência fica
        salva localmente neste dispositivo.
      </span>
    </SectionCard>
  );
}
