import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ArchiveFilled, ColorFilled, PersonFilled } from '@fluentui/react-icons';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { PageHeader } from '../../../shared/ui/index.js';
import { useAuthSession } from '../../auth/index.js';
import { AppearanceSection } from '../components/AppearanceSection.js';
import { ArchivedItemsSection } from '../components/ArchivedItemsSection.js';
import { DeleteAccountDialog } from '../components/DeleteAccountDialog.js';
import { ProfileSection } from '../components/ProfileSection.js';

type SettingsTab = 'profile' | 'appearance' | 'archived';

const VALID_TABS = new Set<string>(['profile', 'appearance', 'archived']);

const useStyles = makeStyles({
  settingsLayout: {
    display: 'flex',
    gap: tokens.spacingHorizontalXL,
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    width: '100%',
  },
  submenuCard: {
    width: '220px',
    flexShrink: 0,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow4,
    padding: tokens.spacingHorizontalS,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
  },
  submenuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    paddingTop: '9px',
    paddingBottom: '9px',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    border: 'none',
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    lineHeight: tokens.lineHeightBase300,
    fontFamily: 'inherit',
    cursor: 'pointer',
    textAlign: 'left',
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
  },
  submenuItemActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
      color: tokens.colorBrandForeground1,
    },
  },
  submenuIcon: {
    fontSize: '16px',
    flexShrink: 0,
  },
  panelColumn: {
    flex: 1,
    minWidth: '300px',
    maxWidth: '820px',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
});

export function SettingsPage() {
  const styles = useStyles();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, updateCurrentUser, clearSessionAfterDeletion } = useAuthSession();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  if (!user) return null;

  const rawTab = searchParams.get('tab') ?? 'profile';
  const activeTab: SettingsTab = VALID_TABS.has(rawTab) ? (rawTab as SettingsTab) : 'profile';

  function selectTab(tab: SettingsTab) {
    const next = new URLSearchParams(searchParams);
    if (tab === 'profile') {
      next.delete('tab');
    } else {
      next.set('tab', tab);
    }
    setSearchParams(next, { replace: true });
  }

  return (
    <>
      <PageHeader
        title="Configurações"
        subtitle="Gerencie seu perfil conectado, aparência da interface e itens arquivados."
      />

      <div className={styles.settingsLayout}>
        <nav className={styles.submenuCard} aria-label="Menu de configurações">
          <button
            type="button"
            className={mergeClasses(styles.submenuItem, activeTab === 'profile' && styles.submenuItemActive)}
            onClick={() => selectTab('profile')}
          >
            <PersonFilled className={styles.submenuIcon} />
            <span>Perfil e sessão</span>
          </button>

          <button
            type="button"
            className={mergeClasses(styles.submenuItem, activeTab === 'appearance' && styles.submenuItemActive)}
            onClick={() => selectTab('appearance')}
          >
            <ColorFilled className={styles.submenuIcon} />
            <span>Aparência</span>
          </button>

          <button
            type="button"
            className={mergeClasses(styles.submenuItem, activeTab === 'archived' && styles.submenuItemActive)}
            onClick={() => selectTab('archived')}
          >
            <ArchiveFilled className={styles.submenuIcon} />
            <span>Itens arquivados</span>
          </button>
        </nav>

        <div className={styles.panelColumn}>
          {activeTab === 'profile' ? (
            <ProfileSection
              user={user}
              onUserUpdated={updateCurrentUser}
              onRequestDeleteAccount={() => setIsDeleteDialogOpen(true)}
            />
          ) : activeTab === 'appearance' ? (
            <AppearanceSection />
          ) : (
            <ArchivedItemsSection />
          )}
        </div>
      </div>

      <DeleteAccountDialog
        open={isDeleteDialogOpen}
        user={user}
        onClose={() => setIsDeleteDialogOpen(false)}
        onAccountDeleted={() => {
          clearSessionAfterDeletion();
          navigate('/login', { replace: true });
        }}
      />
    </>
  );
}
