import type { AuthUser } from '@bianchi-finance/shared';
import { Body1, Button, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { DeleteRegular } from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { SectionCard, StatusBadge } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  rowsStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    width: '100%',
  },
  infoRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    flexWrap: 'wrap',
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
  },
  infoLabel: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  infoValue: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
  },
  dangerCard: {
    width: '100%',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorStatusDangerBorder1}`,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow4,
    padding: tokens.spacingHorizontalXL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  dangerTitle: {
    margin: 0,
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase400,
  },
  dangerTrigger: {
    alignSelf: 'flex-start',
  },
});

interface ProfileSectionProps {
  user: AuthUser;
  onRequestDeleteAccount: () => void;
}

export function ProfileSection({ user, onRequestDeleteAccount }: ProfileSectionProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();

  return (
    <>
      <SectionCard
        title="Perfil conectado"
        ariaLabel="Perfil conectado"
        actions={<StatusBadge tone="success">Autenticado</StatusBadge>}
      >
        <div className={sharedStyles.divider} />

        <div className={styles.rowsStack}>
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>Nome</span>
            <span className={styles.infoValue}>{user.name}</span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>E-mail</span>
            <span className={styles.infoValue}>{user.email}</span>
          </div>
        </div>

        <span className={sharedStyles.rowMeta}>Moeda padrão: BRL (R$) · pt-BR</span>
      </SectionCard>

      <section className={styles.dangerCard} aria-label="Exclusão definitiva da conta">
        <h2 className={styles.dangerTitle}>Excluir conta definitivamente</h2>
        <Body1>
          Esta ação é <strong>irreversível</strong>. Todas as suas contas financeiras, cartões, faturas, categorias,
          transações privadas, sessões e arquivos PDF enviados serão apagados definitivamente.
        </Body1>
        <Body1 className={sharedStyles.rowMeta}>
          Em transações compartilhadas mantidas por outras pessoas, sua identificação será anonimizada como
          &ldquo;Usuário removido&rdquo; para preservar a integridade dos registros delas, sem expor seu nome ou e-mail.
        </Body1>
        <Button
          appearance="primary"
          icon={<DeleteRegular />}
          className={mergeClasses(sharedStyles.dangerButton, styles.dangerTrigger)}
          onClick={onRequestDeleteAccount}
        >
          Excluir minha conta
        </Button>
      </section>
    </>
  );
}
