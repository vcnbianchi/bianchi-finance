import {
  BANK_LABELS,
  CARD_BRAND_LABELS,
  FINANCIAL_ACCOUNT_TYPE_LABELS,
  formatCentsBrl,
  type AuthUser,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
} from '@bianchi-finance/shared';
import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import {
  ArchiveFilled,
  ArrowUndoRegular,
  DeleteRegular,
  PersonFilled,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BankLogo, CardBrandLogo } from '../components/BrandLogos.js';
import { AuthApiError, deleteAccountPermanently } from '../services/authClient.js';
import {
  listCategories,
  listCreditCards,
  listFinancialAccounts,
  unarchiveCategory,
  unarchiveCreditCard,
  unarchiveFinancialAccount,
} from '../services/ledgerClient.js';

type SettingsSection = 'profile' | 'archived';
type ArchivedTab = 'accounts' | 'cards' | 'categories';

const useStyles = makeStyles({
  pageHeader: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  pageTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '24px',
    fontWeight: 600,
    lineHeight: '32px',
  },
  pageSubtitle: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  settingsLayout: {
    display: 'flex',
    gap: '20px',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    width: '100%',
  },
  submenuCard: {
    width: '210px',
    flexShrink: 0,
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    padding: '10px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  submenuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    width: '100%',
    paddingTop: '9px',
    paddingBottom: '9px',
    paddingLeft: '10px',
    paddingRight: '10px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: 'transparent',
    color: '#424242',
    fontSize: '13px',
    fontWeight: 400,
    lineHeight: '18px',
    fontFamily: 'inherit',
    cursor: 'pointer',
    textAlign: 'left',
    ':hover': {
      backgroundColor: '#F5F5F5',
    },
  },
  submenuItemActive: {
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
    fontWeight: 600,
    ':hover': {
      backgroundColor: '#EBF3FC',
    },
  },
  panelColumn: {
    flex: 1,
    minWidth: '300px',
    maxWidth: '820px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  panelCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  cardHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  },
  cardTitleGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  cardTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '16px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  cardSubtitle: {
    color: '#616161',
    fontSize: '12px',
    lineHeight: '16px',
  },
  authBadge: {
    backgroundColor: '#F1FAF1',
    border: '1px solid #9FD89F',
    borderRadius: '4px',
    paddingTop: '3px',
    paddingBottom: '3px',
    paddingLeft: '10px',
    paddingRight: '10px',
    color: '#107C10',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
  },
  divider: {
    width: '100%',
    height: '1px',
    backgroundColor: '#EBEBEB',
  },
  rowsStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    width: '100%',
  },
  infoRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    paddingTop: '12px',
    paddingBottom: '12px',
    paddingLeft: '14px',
    paddingRight: '14px',
  },
  infoLabel: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '16px',
  },
  infoValue: {
    color: '#242424',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '18px',
  },
  footerNote: {
    color: '#616161',
    fontSize: '12px',
    lineHeight: '16px',
  },
  tabsGroup: {
    display: 'flex',
    gap: '6px',
    flexWrap: 'wrap',
  },
  tabButton: {
    border: 'none',
    borderRadius: '4px',
    paddingTop: '5px',
    paddingBottom: '5px',
    paddingLeft: '10px',
    paddingRight: '10px',
    backgroundColor: '#F5F5F5',
    color: '#616161',
    fontSize: '12px',
    fontWeight: 400,
    lineHeight: '16px',
    fontFamily: 'inherit',
    cursor: 'pointer',
  },
  tabButtonActive: {
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
    fontWeight: 600,
  },
  archivedRowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    minWidth: 0,
  },
  archivedTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  archivedBadge: {
    backgroundColor: '#EDEBE9',
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '6px',
    paddingRight: '6px',
    color: '#616161',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '14px',
  },
  restoreButton: {
    height: '32px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 600,
    flexShrink: 0,
  },
  dangerCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    border: '1px solid #F1BBBC',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  dangerTitle: {
    margin: 0,
    color: '#A4262C',
    fontSize: '16px',
    fontWeight: 600,
    lineHeight: '20px',
  },
  dangerButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#C50F1F',
    color: '#FFFFFF',
    ':hover': {
      backgroundColor: '#B10E1C',
      color: '#FFFFFF',
    },
  },
  dialogStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
});

interface SettingsPageProps {
  user: AuthUser;
  csrfToken: string | null;
  onAccountDeleted: () => void;
}

export function SettingsPage({ user, csrfToken, onAccountDeleted }: SettingsPageProps) {
  const styles = useStyles();
  const [section, setSection] = useState<SettingsSection>('profile');
  const [archivedTab, setArchivedTab] = useState<ArchivedTab>('accounts');

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [accounts, setAccounts] = useState<FinancialAccountDto[]>([]);
  const [cards, setCards] = useState<CreditCardDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isLoadingArchived, setIsLoadingArchived] = useState(false);
  const [archivedError, setArchivedError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const loadArchivedData = useCallback(async () => {
    setIsLoadingArchived(true);
    setArchivedError(null);
    try {
      const [accountsData, cardsData, categoriesData] = await Promise.all([
        listFinancialAccounts(),
        listCreditCards(),
        listCategories(),
      ]);
      setAccounts(accountsData);
      setCards(cardsData);
      setCategories(categoriesData);
    } catch (error) {
      setArchivedError(
        error instanceof Error ? error.message : 'Erro ao carregar itens arquivados.',
      );
    } finally {
      setIsLoadingArchived(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'archived') {
      void loadArchivedData();
    }
  }, [section, loadArchivedData]);

  const archivedAccounts = useMemo(
    () => accounts.filter((item) => item.archivedAt !== null),
    [accounts],
  );
  const archivedCards = useMemo(
    () => cards.filter((item) => item.archivedAt !== null),
    [cards],
  );
  const archivedCategories = useMemo(
    () => categories.filter((item) => item.archivedAt !== null),
    [categories],
  );

  async function handleRestoreAccount(account: FinancialAccountDto) {
    setRestoringId(account.id);
    setArchivedError(null);
    try {
      await unarchiveFinancialAccount(account.id, csrfToken);
      await loadArchivedData();
    } catch (error) {
      setArchivedError(error instanceof Error ? error.message : 'Erro ao desarquivar conta.');
    } finally {
      setRestoringId(null);
    }
  }

  async function handleRestoreCard(card: CreditCardDto) {
    setRestoringId(card.id);
    setArchivedError(null);
    try {
      await unarchiveCreditCard(card.id, csrfToken);
      await loadArchivedData();
    } catch (error) {
      setArchivedError(error instanceof Error ? error.message : 'Erro ao desarquivar cartão.');
    } finally {
      setRestoringId(null);
    }
  }

  async function handleRestoreCategory(category: CategoryDto) {
    setRestoringId(category.id);
    setArchivedError(null);
    try {
      await unarchiveCategory(category.id, csrfToken);
      await loadArchivedData();
    } catch (error) {
      setArchivedError(error instanceof Error ? error.message : 'Erro ao desarquivar categoria.');
    } finally {
      setRestoringId(null);
    }
  }

  async function handleConfirmDeleteAccount() {
    if (!deletePassword) {
      setDeleteError('Informe sua senha atual para confirmar a exclusão definitiva da conta.');
      return;
    }
    setIsDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteAccountPermanently(deletePassword, csrfToken);
      setIsDeleteDialogOpen(false);
      // Fluent UI's modal Dialog (tabster) marks #root with aria-hidden="true" while open;
      // ensure it is cleared before SettingsPage unmounts and navigates to /login.
      window.requestAnimationFrame(() => {
        const rootEl = document.getElementById('root');
        if (rootEl?.getAttribute('aria-hidden') === 'true') {
          rootEl.removeAttribute('aria-hidden');
        }
        onAccountDeleted();
      });
    } catch (error) {
      setDeleteError(
        error instanceof AuthApiError
          ? error.message
          : 'Não foi possível excluir sua conta. Verifique sua senha e tente novamente.',
      );
    } finally {
      setIsDeletingAccount(false);
    }
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>Configurações</h1>
        <span className={styles.pageSubtitle}>
          Gerencie seu perfil conectado, preferências da conta e itens arquivados.
        </span>
      </div>

      <div className={styles.settingsLayout}>
        <nav className={styles.submenuCard} aria-label="Menu de configurações">
          <button
            type="button"
            className={mergeClasses(
              styles.submenuItem,
              section === 'profile' && styles.submenuItemActive,
            )}
            onClick={() => setSection('profile')}
          >
            <PersonFilled style={{ fontSize: '16px' }} />
            <span>Perfil e sessão</span>
          </button>

          <button
            type="button"
            className={mergeClasses(
              styles.submenuItem,
              section === 'archived' && styles.submenuItemActive,
            )}
            onClick={() => setSection('archived')}
          >
            <ArchiveFilled style={{ fontSize: '16px' }} />
            <span>Itens arquivados</span>
          </button>
        </nav>

        <div className={styles.panelColumn}>
          {section === 'profile' ? (
            <>
            <section className={styles.panelCard} aria-label="Perfil conectado">
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Perfil conectado</h2>
                <span className={styles.authBadge}>Autenticado</span>
              </div>

              <div className={styles.divider} />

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

              <span className={styles.footerNote}>Moeda padrão: BRL (R$) · pt-BR</span>
            </section>

            <section className={styles.dangerCard} aria-label="Exclusão definitiva da conta">
              <h2 className={styles.dangerTitle}>Excluir conta definitivamente</h2>
              <Body1>
                Esta ação é <strong>irreversível</strong>. Todas as suas contas financeiras,
                cartões, faturas, categorias, transações privadas, sessões e arquivos PDF enviados
                serão apagados definitivamente.
              </Body1>
              <Body1 className={styles.cardSubtitle}>
                Em transações compartilhadas mantidas por outras pessoas, sua identificação será
                anonimizada como &ldquo;Usuário removido&rdquo; para preservar a integridade dos
                registros delas, sem expor seu nome ou e-mail.
              </Body1>
              <Button
                appearance="primary"
                icon={<DeleteRegular />}
                className={styles.dangerButton}
                onClick={() => {
                  setDeletePassword('');
                  setDeleteError(null);
                  setIsDeleteDialogOpen(true);
                }}
              >
                Excluir minha conta
              </Button>
            </section>
            </>
          ) : (
            <section className={styles.panelCard} aria-label="Itens arquivados">
              <div className={styles.cardHeader}>
                <div className={styles.cardTitleGroup}>
                  <h2 className={styles.cardTitle}>Itens arquivados</h2>
                  <span className={styles.cardSubtitle}>
                    Visualize e restaure contas, cartões ou categorias arquivados anteriormente.
                  </span>
                </div>

                <div className={styles.tabsGroup} role="tablist" aria-label="Tipo de item arquivado">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={archivedTab === 'accounts'}
                    className={mergeClasses(
                      styles.tabButton,
                      archivedTab === 'accounts' && styles.tabButtonActive,
                    )}
                    onClick={() => setArchivedTab('accounts')}
                  >
                    Contas ({archivedAccounts.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={archivedTab === 'cards'}
                    className={mergeClasses(
                      styles.tabButton,
                      archivedTab === 'cards' && styles.tabButtonActive,
                    )}
                    onClick={() => setArchivedTab('cards')}
                  >
                    Cartões ({archivedCards.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={archivedTab === 'categories'}
                    className={mergeClasses(
                      styles.tabButton,
                      archivedTab === 'categories' && styles.tabButtonActive,
                    )}
                    onClick={() => setArchivedTab('categories')}
                  >
                    Categorias ({archivedCategories.length})
                  </button>
                </div>
              </div>

              <div className={styles.divider} />

              {archivedError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{archivedError}</MessageBarBody>
                </MessageBar>
              ) : null}

              {isLoadingArchived ? (
                <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
                  <Spinner label="Carregando itens arquivados..." />
                </div>
              ) : archivedTab === 'accounts' ? (
                archivedAccounts.length === 0 ? (
                  <Body1 style={{ color: '#616161' }}>Nenhuma conta arquivada no momento.</Body1>
                ) : (
                  <div className={styles.rowsStack}>
                    {archivedAccounts.map((account) => (
                      <div key={account.id} className={styles.infoRow}>
                        <div className={styles.archivedRowLeft}>
                          <BankLogo bankCode={account.bankCode} size={32} />
                          <div>
                            <div className={styles.archivedTitleRow}>
                              <span className={styles.infoValue}>{account.name}</span>
                              <span className={styles.archivedBadge}>Arquivada</span>
                            </div>
                            <span className={styles.cardSubtitle}>
                              {BANK_LABELS[account.bankCode]} · {FINANCIAL_ACCOUNT_TYPE_LABELS[account.type]} ·
                              Saldo inicial: {formatCentsBrl(account.initialBalanceCents)}
                            </span>
                          </div>
                        </div>
                        <Button
                          appearance="secondary"
                          icon={<ArrowUndoRegular />}
                          className={styles.restoreButton}
                          disabled={restoringId === account.id}
                          onClick={() => void handleRestoreAccount(account)}
                        >
                          Desarquivar
                        </Button>
                      </div>
                    ))}
                  </div>
                )
              ) : archivedTab === 'cards' ? (
                archivedCards.length === 0 ? (
                  <Body1 style={{ color: '#616161' }}>Nenhum cartão arquivado no momento.</Body1>
                ) : (
                  <div className={styles.rowsStack}>
                    {archivedCards.map((card) => (
                      <div key={card.id} className={styles.infoRow}>
                        <div className={styles.archivedRowLeft}>
                          <CardBrandLogo brand={card.brand} size={26} />
                          <div>
                            <div className={styles.archivedTitleRow}>
                              <span className={styles.infoValue}>{card.name}</span>
                              <span className={styles.archivedBadge}>Arquivado</span>
                            </div>
                            <span className={styles.cardSubtitle}>
                              {CARD_BRAND_LABELS[card.brand]} · Fecha dia {card.closingDay} · Vence
                              dia {card.dueDay} · BRL
                            </span>
                          </div>
                        </div>
                        <Button
                          appearance="secondary"
                          icon={<ArrowUndoRegular />}
                          className={styles.restoreButton}
                          disabled={restoringId === card.id}
                          onClick={() => void handleRestoreCard(card)}
                        >
                          Desarquivar
                        </Button>
                      </div>
                    ))}
                  </div>
                )
              ) : archivedCategories.length === 0 ? (
                <Body1 style={{ color: '#616161' }}>Nenhuma categoria arquivada no momento.</Body1>
              ) : (
                <div className={styles.rowsStack}>
                  {archivedCategories.map((category) => (
                    <div key={category.id} className={styles.infoRow}>
                      <div className={styles.archivedTitleRow}>
                        <span className={styles.infoValue}>{category.name}</span>
                        <span className={styles.archivedBadge}>Arquivada</span>
                      </div>
                      <Button
                        appearance="secondary"
                        icon={<ArrowUndoRegular />}
                        className={styles.restoreButton}
                        disabled={restoringId === category.id}
                        onClick={() => void handleRestoreCategory(category)}
                      >
                        Desarquivar
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <Dialog
        open={isDeleteDialogOpen}
        onOpenChange={(_ev, data) => {
          if (!data.open && !isDeletingAccount) {
            setIsDeleteDialogOpen(false);
            setDeletePassword('');
            setDeleteError(null);
          }
        }}
      >
        <DialogSurface>
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              void handleConfirmDeleteAccount();
            }}
          >
            <DialogBody>
              <DialogTitle>Confirmar exclusão definitiva da conta</DialogTitle>
              <DialogContent>
                <div className={styles.dialogStack}>
                  {deleteError ? (
                    <MessageBar intent="error">
                      <MessageBarBody>{deleteError}</MessageBarBody>
                    </MessageBar>
                  ) : null}
                  <Body1>
                    Para proteger sua conta (<strong>{user.email}</strong>), confirme sua senha
                    atual antes de apagar definitivamente seus dados privados e arquivos PDF.
                  </Body1>
                  <Field label="Senha atual">
                    <Input
                      type="password"
                      autoComplete="current-password"
                      value={deletePassword}
                      disabled={isDeletingAccount}
                      onChange={(_ev, data) => setDeletePassword(data.value)}
                    />
                  </Field>
                </div>
              </DialogContent>
              <DialogActions>
                <Button
                  type="button"
                  appearance="secondary"
                  disabled={isDeletingAccount}
                  onClick={() => {
                    setIsDeleteDialogOpen(false);
                    setDeletePassword('');
                    setDeleteError(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  appearance="primary"
                  className={styles.dangerButton}
                  disabled={isDeletingAccount || !deletePassword}
                >
                  {isDeletingAccount ? 'Excluindo conta...' : 'Excluir definitivamente'}
                </Button>
              </DialogActions>
            </DialogBody>
          </form>
        </DialogSurface>
      </Dialog>
    </>
  );
}
