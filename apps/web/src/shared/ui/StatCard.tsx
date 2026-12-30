import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow2,
    padding: tokens.spacingHorizontalL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
  },
  label: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase200,
  },
  value: {
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase500,
    color: tokens.colorNeutralForeground1,
  },
  valueLarge: {
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
  },
  toneBrand: {
    color: tokens.colorBrandForeground1,
  },
  toneSuccess: {
    color: tokens.colorStatusSuccessForeground1,
  },
  toneDanger: {
    color: tokens.colorStatusDangerForeground1,
  },
  note: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase100,
  },
});

export type StatTone = 'neutral' | 'brand' | 'success' | 'danger';

export interface StatCardProps {
  label: string;
  value: string;
  note?: string;
  tone?: StatTone;
  large?: boolean;
}

export function StatCard({ label, value, note, tone = 'neutral', large = false }: StatCardProps) {
  const styles = useStyles();

  const toneClass =
    tone === 'brand'
      ? styles.toneBrand
      : tone === 'success'
        ? styles.toneSuccess
        : tone === 'danger'
          ? styles.toneDanger
          : undefined;

  return (
    <div className={styles.card}>
      <span className={styles.label}>{label}</span>
      <span className={mergeClasses(styles.value, large && styles.valueLarge, toneClass)}>{value}</span>
      {note ? <span className={styles.note}>{note}</span> : null}
    </div>
  );
}
