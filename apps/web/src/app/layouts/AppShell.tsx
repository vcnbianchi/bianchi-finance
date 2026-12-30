import {
  Button,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  OverlayDrawer,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowSwapFilled,
  BuildingBankFilled,
  ChevronRightRegular,
  DismissRegular,
  DocumentFilled,
  HomeFilled,
  NavigationRegular,
  PaymentFilled,
  PeopleFilled,
  QuestionCircleRegular,
  SettingsFilled,
  SignOutRegular,
  TagFilled,
  WeatherMoonRegular,
  WeatherSunnyRegular,
} from '@fluentui/react-icons';
import { useQuery } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuthSession } from '../../features/auth/index.js';
import { listShareInvitations, listSharedTransactions } from '../../services/sharingClient.js';
import { queryKeys } from '../../shared/api/index.js';
import { useMediaQuery } from '../../shared/hooks/index.js';
import { useThemePreference, type ThemePreference } from '../../shared/providers/index.js';
import { BianchiFinanceLogo, LoadingState } from '../../shared/ui/index.js';

const MOBILE_MEDIA_QUERY = '(max-width: 899px)';

const useStyles = makeStyles({
  shell: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  topBar: {
    height: '56px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalXL,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    position: 'sticky',
    top: 0,
    zIndex: 10,
    flexShrink: 0,
  },
  topBarLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  brandLink: {
    display: 'inline-flex',
    alignItems: 'center',
    textDecoration: 'none',
    borderRadius: tokens.borderRadiusMedium,
    padding: '2px 4px',
    ':focus-visible': {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '2px',
    },
  },
  bodyRow: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
  },
  sidebar: {
    width: '232px',
    flexShrink: 0,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
  },
  drawerContent: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    height: '100%',
    gap: tokens.spacingVerticalL,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalM,
  },
  navList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    height: '38px',
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    lineHeight: tokens.lineHeightBase300,
    textDecoration: 'none',
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
    ':focus-visible': {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '-2px',
    },
  },
  navItemActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
      color: tokens.colorBrandForeground1,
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
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorStatusDangerBackground3,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: '18px',
    textAlign: 'center',
  },
  bottomSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingTop: tokens.spacingVerticalM,
  },
  profileTrigger: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    height: '44px',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    border: 'none',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    fontFamily: 'inherit',
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  profileTriggerActive: {
    backgroundColor: tokens.colorBrandBackground2,
    ':hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
    },
  },
  profileLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  avatarCircle: {
    width: '28px',
    height: '28px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase100,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  profileName: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase200,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '132px',
  },
  profileNameActive: {
    color: tokens.colorBrandForeground1,
  },
  chevronIcon: {
    fontSize: '14px',
    color: tokens.colorNeutralForeground3,
    flexShrink: 0,
  },
  chevronIconActive: {
    color: tokens.colorBrandForeground1,
  },
  profilePopover: {
    minWidth: '200px',
    padding: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16,
  },
  dangerMenuItem: {
    color: tokens.colorStatusDangerForeground1,
    ':hover': {
      color: tokens.colorStatusDangerForeground1,
    },
  },
  main: {
    flex: 1,
    minWidth: 0,
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalXXL,
    '@media (max-width: 899px)': {
      paddingTop: tokens.spacingVerticalL,
      paddingBottom: tokens.spacingVerticalL,
      paddingLeft: tokens.spacingHorizontalL,
      paddingRight: tokens.spacingHorizontalL,
    },
  },
  mainInner: {
    width: '100%',
    maxWidth: '1164px',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXL,
  },
});

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return 'U';
  const last = parts[parts.length - 1];
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

const NAV_ITEMS = [
  { to: '/', label: 'Início', icon: <HomeFilled />, end: true },
  { to: '/transactions', label: 'Transações', icon: <ArrowSwapFilled />, end: false },
  { to: '/shared', label: 'Compartilhadas', icon: <PeopleFilled />, end: false },
  { to: '/accounts', label: 'Contas', icon: <BuildingBankFilled />, end: false },
  { to: '/credit-cards', label: 'Cartões', icon: <PaymentFilled />, end: false },
  { to: '/categories', label: 'Categorias', icon: <TagFilled />, end: false },
  { to: '/documents', label: 'Documentos', icon: <DocumentFilled />, end: false },
] as const;

export function AppShell() {
  const styles = useStyles();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthSession();
  const { preference, resolvedTheme, setPreference } = useThemePreference();
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const invitationsQuery = useQuery({
    queryKey: queryKeys.sharing.invitations(),
    queryFn: ({ signal }) => listShareInvitations(signal),
    enabled: Boolean(user),
  });

  const sharedTxsQuery = useQuery({
    queryKey: queryKeys.sharing.transactions(),
    queryFn: ({ signal }) => listSharedTransactions(signal),
    enabled: Boolean(user),
  });

  const reconfirmCount = (sharedTxsQuery.data ?? []).filter(
    (tx) => !tx.cancelledAt && tx.myShare.invitationStatus === 'pending_reconfirmation',
  ).length;
  const sharedNotificationCount = (invitationsQuery.data?.length ?? 0) + reconfirmCount;

  if (!user) {
    return null;
  }

  const isSettingsActive = location.pathname.startsWith('/settings');

  const handleLogout = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const renderNavContent = (onItemClick?: () => void) => (
    <>
      <nav className={styles.navList} aria-label="Menu de seções">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onItemClick}
            className={({ isActive }) => mergeClasses(styles.navItem, isActive && styles.navItemActive)}
          >
            <span className={styles.navIcon} aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
            {item.to === '/shared' && sharedNotificationCount > 0 ? (
              <span
                className={styles.navBadge}
                aria-label={`${sharedNotificationCount} pendência(s) em compartilhadas`}
              >
                {sharedNotificationCount}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>

      <div className={styles.bottomSection}>
        <NavLink
          to="/support"
          onClick={onItemClick}
          className={({ isActive }) => mergeClasses(styles.navItem, isActive && styles.navItemActive)}
        >
          <span className={styles.navIcon} aria-hidden="true">
            <QuestionCircleRegular />
          </span>
          <span>Suporte</span>
        </NavLink>

        <Menu
          positioning="after-bottom"
          checkedValues={{ theme: [preference] }}
          onCheckedValueChange={(_, data) => {
            if (data.name === 'theme') {
              const selected = data.checkedItems[0];
              if (selected === 'light' || selected === 'dark' || selected === 'system') {
                setPreference(selected as ThemePreference);
              }
            }
          }}
        >
          <MenuTrigger disableButtonEnhancement>
            <button
              type="button"
              className={mergeClasses(styles.profileTrigger, isSettingsActive && styles.profileTriggerActive)}
              aria-label={`Menu do perfil de ${user.name}`}
            >
              <span className={styles.profileLeft}>
                <span className={styles.avatarCircle} aria-hidden="true">
                  {getUserInitials(user.name)}
                </span>
                <span className={mergeClasses(styles.profileName, isSettingsActive && styles.profileNameActive)}>
                  {user.name}
                </span>
              </span>
              <ChevronRightRegular
                className={mergeClasses(styles.chevronIcon, isSettingsActive && styles.chevronIconActive)}
              />
            </button>
          </MenuTrigger>

          <MenuPopover className={styles.profilePopover}>
            <MenuList>
              <MenuItem
                icon={<SettingsFilled />}
                onClick={() => {
                  onItemClick?.();
                  navigate('/settings');
                }}
              >
                Configurações
              </MenuItem>
              <MenuDivider />
              <MenuGroup>
                <MenuGroupHeader>Aparência</MenuGroupHeader>
                <MenuItemRadio name="theme" value="light" icon={<WeatherSunnyRegular />}>
                  Claro
                </MenuItemRadio>
                <MenuItemRadio name="theme" value="dark" icon={<WeatherMoonRegular />}>
                  Escuro
                </MenuItemRadio>
                <MenuItemRadio name="theme" value="system">
                  Sistema
                </MenuItemRadio>
              </MenuGroup>
              <MenuDivider />
              <MenuItem className={styles.dangerMenuItem} icon={<SignOutRegular />} onClick={() => void handleLogout()}>
                Sair
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </>
  );

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <div className={styles.topBarLeft}>
          {isMobile ? (
            <Button
              appearance="subtle"
              icon={<NavigationRegular />}
              aria-label="Abrir menu de navegação"
              onClick={() => setDrawerOpen(true)}
            />
          ) : null}
          <NavLink to="/" className={styles.brandLink} aria-label="Bianchi Finance — Ir para o início">
            <BianchiFinanceLogo variant={resolvedTheme} layout="compact" markSize={28} />
          </NavLink>
        </div>

        <Button
          appearance="subtle"
          icon={resolvedTheme === 'dark' ? <WeatherSunnyRegular /> : <WeatherMoonRegular />}
          aria-label={resolvedTheme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
          onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
        />
      </header>

      <div className={styles.bodyRow}>
        {isMobile ? (
          <OverlayDrawer
            open={drawerOpen}
            onOpenChange={(_, data) => setDrawerOpen(data.open)}
            position="start"
            size="small"
            aria-label="Navegação principal"
          >
            <DrawerHeader>
              <DrawerHeaderTitle
                action={
                  <Button
                    appearance="subtle"
                    aria-label="Fechar menu"
                    icon={<DismissRegular />}
                    onClick={() => setDrawerOpen(false)}
                  />
                }
              >
                <BianchiFinanceLogo variant={resolvedTheme} layout="compact" markSize={24} />
              </DrawerHeaderTitle>
            </DrawerHeader>
            <DrawerBody className={styles.drawerContent}>{renderNavContent(() => setDrawerOpen(false))}</DrawerBody>
          </OverlayDrawer>
        ) : (
          <aside className={styles.sidebar} aria-label="Navegação principal">
            {renderNavContent()}
          </aside>
        )}

        <main className={styles.main}>
          <div className={styles.mainInner}>
            <Suspense fallback={<LoadingState label="Carregando seção..." />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
