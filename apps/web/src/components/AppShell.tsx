import type { AuthUser } from '@bianchi-finance/shared';
import {
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import {
  ArrowSwapFilled,
  BuildingBankFilled,
  ChevronRightRegular,
  DocumentFilled,
  HomeFilled,
  PaymentFilled,
  PeopleFilled,
  QuestionCircleRegular,
  SettingsFilled,
  SignOutRegular,
  TagFilled,
} from '@fluentui/react-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { listShareInvitations, listSharedTransactions } from '../services/sharingClient.js';

export type AppRoutePath =
  | '/'
  | '/transactions'
  | '/shared'
  | '/accounts'
  | '/credit-cards'
  | '/categories'
  | '/documents'
  | '/support'
  | '/settings';

const useStyles = makeStyles({
  shell: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#FAFAFA',
  },
  topBar: {
    height: '52px',
    display: 'flex',
    alignItems: 'center',
    paddingLeft: '20px',
    paddingRight: '24px',
    backgroundColor: '#FFFFFF',
    borderBottom: '1px solid #E0E0E0',
    position: 'sticky',
    top: 0,
    zIndex: 10,
    flexShrink: 0,
  },
  brandGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    cursor: 'pointer',
    backgroundColor: 'transparent',
    border: 'none',
    padding: 0,
    fontFamily: 'inherit',
  },
  brandMark: {
    width: '30px',
    height: '30px',
    borderRadius: '6px',
    backgroundColor: '#0F6CBD',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandTitle: {
    color: '#242424',
    fontSize: '15px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  bodyRow: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
  },
  sidebar: {
    width: '220px',
    flexShrink: 0,
    backgroundColor: '#FFFFFF',
    borderRight: '1px solid #E0E0E0',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingTop: '16px',
    paddingBottom: '16px',
    paddingLeft: '12px',
    paddingRight: '12px',
  },
  navList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    height: '36px',
    paddingLeft: '12px',
    paddingRight: '12px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: 'transparent',
    color: '#424242',
    fontSize: '14px',
    fontWeight: 400,
    lineHeight: '18px',
    fontFamily: 'inherit',
    cursor: 'pointer',
    textAlign: 'left',
    ':hover': {
      backgroundColor: '#F5F5F5',
    },
  },
  navItemActive: {
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
    fontWeight: 600,
    ':hover': {
      backgroundColor: '#EBF3FC',
    },
  },
  navIcon: {
    fontSize: '18px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  navBadge: {
    marginLeft: 'auto',
    minWidth: '18px',
    height: '18px',
    paddingLeft: '5px',
    paddingRight: '5px',
    borderRadius: '999px',
    backgroundColor: '#C50F1F',
    color: '#FFFFFF',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '18px',
    textAlign: 'center',
  },
  bottomSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    borderTop: '1px solid #EBEBEB',
    paddingTop: '12px',
  },
  profileTrigger: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    height: '42px',
    paddingLeft: '10px',
    paddingRight: '10px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    fontFamily: 'inherit',
    ':hover': {
      backgroundColor: '#F5F5F5',
    },
  },
  profileTriggerActive: {
    backgroundColor: '#EBF3FC',
    ':hover': {
      backgroundColor: '#EBF3FC',
    },
  },
  profileLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    minWidth: 0,
  },
  avatarCircle: {
    width: '26px',
    height: '26px',
    borderRadius: '999px',
    backgroundColor: '#0F6CBD',
    color: '#FFFFFF',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '14px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  profileName: {
    color: '#242424',
    fontSize: '13px',
    fontWeight: 600,
    lineHeight: '16px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '124px',
  },
  profileNameActive: {
    color: '#0F6CBD',
  },
  chevronIcon: {
    fontSize: '14px',
    color: '#616161',
    flexShrink: 0,
  },
  chevronIconActive: {
    color: '#0F6CBD',
  },
  profilePopover: {
    minWidth: '180px',
    padding: '6px',
    borderRadius: '6px',
    border: '1px solid #E0E0E0',
    boxShadow: '0px 4px 12px rgba(0, 0, 0, 0.12)',
  },
  dangerMenuItem: {
    color: '#B10E1C',
    ':hover': {
      color: '#B10E1C',
    },
  },
  main: {
    flex: 1,
    minWidth: 0,
    paddingTop: '24px',
    paddingBottom: '24px',
    paddingLeft: '28px',
    paddingRight: '28px',
  },
  mainInner: {
    width: '100%',
    maxWidth: '1164px',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
});

function BrandWalletIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 7h16v10H4V7zm2 2v6h12V9H6zm6 1.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return 'U';
  const last = parts[parts.length - 1];
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

interface AppShellProps {
  user: AuthUser;
  currentPath: AppRoutePath;
  onNavigate: (path: string) => void;
  onLogout: () => Promise<void>;
  children: ReactNode;
}

export function AppShell({ user, currentPath, onNavigate, onLogout, children }: AppShellProps) {
  const styles = useStyles();
  const [sharedNotificationCount, setSharedNotificationCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listShareInvitations(controller.signal),
      listSharedTransactions(controller.signal),
    ])
      .then(([invitations, sharedTxs]) => {
        if (controller.signal.aborted) return;
        const reconfirmCount = sharedTxs.filter(
          (tx) => !tx.cancelledAt && tx.myShare.invitationStatus === 'pending_reconfirmation',
        ).length;
        setSharedNotificationCount(invitations.length + reconfirmCount);
      })
      .catch(() => {
        // Non-blocking badge refresh; pages handle their own error states.
      });
    return () => controller.abort();
  }, [currentPath, user.id]);

  const navItems: Array<{ path: AppRoutePath; label: string; icon: JSX.Element }> = [
    { path: '/', label: 'Início', icon: <HomeFilled /> },
    { path: '/transactions', label: 'Transações', icon: <ArrowSwapFilled /> },
    { path: '/shared', label: 'Compartilhadas', icon: <PeopleFilled /> },
    { path: '/accounts', label: 'Contas', icon: <BuildingBankFilled /> },
    { path: '/credit-cards', label: 'Cartões', icon: <PaymentFilled /> },
    { path: '/categories', label: 'Categorias', icon: <TagFilled /> },
    { path: '/documents', label: 'Documentos', icon: <DocumentFilled /> },
  ];

  const isSettingsActive = currentPath === '/settings';

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <button
          type="button"
          className={styles.brandGroup}
          onClick={() => onNavigate('/')}
        >
          <span className={styles.brandMark} aria-hidden="true">
            <BrandWalletIcon />
          </span>
          <span className={styles.brandTitle}>Bianchi Finance</span>
        </button>
      </header>

      <div className={styles.bodyRow}>
        <aside className={styles.sidebar} aria-label="Navegação principal">
          <nav className={styles.navList}>
            {navItems.map((item) => {
              const isActive = currentPath === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  className={mergeClasses(
                    styles.navItem,
                    isActive && styles.navItemActive,
                  )}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onNavigate(item.path)}
                >
                  <span className={styles.navIcon} aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                  {item.path === '/shared' && sharedNotificationCount > 0 && (
                    <span
                      className={styles.navBadge}
                      aria-label={`${sharedNotificationCount} pendência(s) em compartilhadas`}
                    >
                      {sharedNotificationCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className={styles.bottomSection}>
            <button
              type="button"
              className={mergeClasses(
                styles.navItem,
                currentPath === '/support' && styles.navItemActive,
              )}
              aria-current={currentPath === '/support' ? 'page' : undefined}
              onClick={() => onNavigate('/support')}
            >
              <span className={styles.navIcon} aria-hidden="true">
                <QuestionCircleRegular />
              </span>
              <span>Suporte</span>
            </button>

            <Menu positioning="after-bottom">
              <MenuTrigger disableButtonEnhancement>
                <button
                  type="button"
                  className={mergeClasses(
                    styles.profileTrigger,
                    isSettingsActive && styles.profileTriggerActive,
                  )}
                  aria-label={`Menu do perfil de ${user.name}`}
                >
                  <span className={styles.profileLeft}>
                    <span className={styles.avatarCircle} aria-hidden="true">
                      {getUserInitials(user.name)}
                    </span>
                    <span
                      className={mergeClasses(
                        styles.profileName,
                        isSettingsActive && styles.profileNameActive,
                      )}
                    >
                      {user.name}
                    </span>
                  </span>
                  <ChevronRightRegular
                    className={mergeClasses(
                      styles.chevronIcon,
                      isSettingsActive && styles.chevronIconActive,
                    )}
                  />
                </button>
              </MenuTrigger>

              <MenuPopover className={styles.profilePopover}>
                <MenuList>
                  <MenuItem icon={<SettingsFilled />} onClick={() => onNavigate('/settings')}>
                    Configurações
                  </MenuItem>
                  <MenuItem
                    className={styles.dangerMenuItem}
                    icon={<SignOutRegular style={{ color: '#B10E1C' }} />}
                    onClick={() => void onLogout()}
                  >
                    Sair
                  </MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
          </div>
        </aside>

        <main className={styles.main}>
          <div className={styles.mainInner}>{children}</div>
        </main>
      </div>
    </div>
  );
}
