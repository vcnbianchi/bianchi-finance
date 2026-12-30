import { makeStyles, tokens } from '@fluentui/react-components';

const useStyles = makeStyles({
  badgeButton: {
    borderRadius: tokens.borderRadiusSmall,
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase100,
    backgroundColor: tokens.colorBrandBackground2,
    border: `1px solid ${tokens.colorBrandStroke2}`,
    color: tokens.colorBrandForeground1,
    cursor: 'pointer',
    fontFamily: 'inherit',
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
    },
  },
});

export interface InstallmentBadgeButtonProps {
  installmentNumber: number;
  totalInstallments: number;
  onClick: () => void;
}

export function InstallmentBadgeButton({ installmentNumber, totalInstallments, onClick }: InstallmentBadgeButtonProps) {
  const styles = useStyles();
  return (
    <button type="button" className={styles.badgeButton} onClick={onClick}>
      Parcela {installmentNumber}/{totalInstallments}
    </button>
  );
}
