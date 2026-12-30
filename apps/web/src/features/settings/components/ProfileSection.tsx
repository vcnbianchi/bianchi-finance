import type { AuthUser } from '@bianchi-finance/shared';
import { Body1, Button, Dropdown, Field, Option, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { DeleteRegular, SaveRegular } from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { SectionCard, StatusBadge } from '../../../shared/ui/index.js';
import { updateProfilePreferences } from '../../auth/index.js';

const COMMON_TIMEZONES = [
  { value: 'America/Sao_Paulo', label: 'America/Sao_Paulo (Brasília)' },
  { value: 'America/Manaus', label: 'America/Manaus (Amazonas)' },
  { value: 'America/Fortaleza', label: 'America/Fortaleza (Nordeste)' },
  { value: 'America/Rio_Branco', label: 'America/Rio_Branco (Acre)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'America/New_York (EUA Leste)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (EUA Pacífico)' },
  { value: 'Europe/Lisbon', label: 'Europe/Lisbon (Portugal)' },
  { value: 'Europe/London', label: 'Europe/London (Reino Unido)' },
  { value: 'Europe/Madrid', label: 'Europe/Madrid (Espanha)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (Japão)' },
] as const;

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
  preferencesRow: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalM,
    flexWrap: 'wrap',
  },
  timezoneField: {
    flex: '1 1 260px',
    maxWidth: '380px',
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
  onUserUpdated?: (nextUser: AuthUser) => void;
  onRequestDeleteAccount: () => void;
}

export function ProfileSection({ user, onUserUpdated, onRequestDeleteAccount }: ProfileSectionProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const toast = useAppToast();

  const [selectedTimezone, setSelectedTimezone] = useState(user.timezone);
  const [isSavingPreferences, setIsSavingPreferences] = useState(false);

  useEffect(() => {
    setSelectedTimezone(user.timezone);
  }, [user.timezone]);

  const timezoneOptions = COMMON_TIMEZONES.some((tz) => tz.value === user.timezone)
    ? COMMON_TIMEZONES
    : [{ value: user.timezone, label: user.timezone }, ...COMMON_TIMEZONES];

  const selectedTimezoneLabel = timezoneOptions.find((tz) => tz.value === selectedTimezone)?.label ?? selectedTimezone;

  const hasChanges = selectedTimezone !== user.timezone;

  const handleSavePreferences = async () => {
    if (!hasChanges) return;
    setIsSavingPreferences(true);
    try {
      const updated = await updateProfilePreferences({ timezone: selectedTimezone });
      onUserUpdated?.(updated);
      toast.showSuccess(`Fuso horário atualizado para ${updated.timezone}.`);
    } catch (err) {
      toast.showError(resolveApiErrorMessage(err, 'Não foi possível salvar o fuso horário.'));
    } finally {
      setIsSavingPreferences(false);
    }
  };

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
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>Moeda padrão</span>
            <span className={styles.infoValue}>{user.defaultCurrencyCode}</span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>Fuso horário financeiro</span>
            <span className={styles.infoValue}>{user.timezone}</span>
          </div>
        </div>

        <div className={styles.preferencesRow}>
          <Field label="Alterar fuso horário das datas financeiras" className={styles.timezoneField}>
            <Dropdown
              aria-label="Fuso horário das datas financeiras"
              className={sharedStyles.fullWidthControl}
              value={selectedTimezoneLabel}
              selectedOptions={[selectedTimezone]}
              disabled={isSavingPreferences}
              onOptionSelect={(_, data) => {
                if (data.optionValue) {
                  setSelectedTimezone(data.optionValue);
                }
              }}
            >
              {timezoneOptions.map((tz) => (
                <Option key={tz.value} value={tz.value}>
                  {tz.label}
                </Option>
              ))}
            </Dropdown>
          </Field>

          <Button
            appearance="primary"
            className={sharedStyles.primaryButton}
            icon={<SaveRegular />}
            disabled={!hasChanges || isSavingPreferences}
            onClick={() => void handleSavePreferences()}
          >
            {isSavingPreferences ? 'Salvando...' : 'Salvar fuso horário'}
          </Button>
        </div>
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
