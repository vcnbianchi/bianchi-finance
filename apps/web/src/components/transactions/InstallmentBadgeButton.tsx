import { makeStyles } from '@fluentui/react-components';

const useStyles = makeStyles({
  badgeButton: {
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '8px',
    paddingRight: '8px',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '16px',
    backgroundColor: '#EBF3FC',
    border: '1px solid #B4D6FA',
    color: '#0F6CBD',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
});

interface InstallmentBadgeButtonProps {
  installmentNumber: number;
  totalInstallments: number;
  onClick: () => void;
}

export function InstallmentBadgeButton({
  installmentNumber,
  totalInstallments,
  onClick,
}: InstallmentBadgeButtonProps) {
  const styles = useStyles();
  return (
    <button type="button" className={styles.badgeButton} onClick={onClick}>
      Parcela {installmentNumber}/{totalInstallments}
    </button>
  );
}
