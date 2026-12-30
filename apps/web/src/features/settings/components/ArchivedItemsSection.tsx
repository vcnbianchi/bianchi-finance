import {
  BANK_LABELS,
  CARD_BRAND_LABELS,
  FINANCIAL_ACCOUNT_TYPE_LABELS,
  formatMoneyCents,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
} from '@bianchi-finance/shared';
import { Button, MessageBar, MessageBarBody, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ArrowUndoRegular } from '@fluentui/react-icons';
import { useMemo, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import {
  BankLogo,
  CardBrandLogo,
  EmptyState,
  LoadingState,
  SectionCard,
  StatusBadge,
} from '../../../shared/ui/index.js';
import { useFinancialAccountsQuery, useUnarchiveFinancialAccountMutation } from '../../accounts/index.js';
import { useCategoriesQuery, useUnarchiveCategoryMutation } from '../../categories/index.js';
import { useCreditCardsQuery, useUnarchiveCreditCardMutation } from '../../credit-cards/index.js';

type ArchivedTab = 'accounts' | 'cards' | 'categories';

const EMPTY_ACCOUNTS: FinancialAccountDto[] = [];
const EMPTY_CARDS: CreditCardDto[] = [];
const EMPTY_CATEGORIES: CategoryDto[] = [];

const useStyles = makeStyles({
  tabsGroup: {
    display: 'flex',
    gap: tokens.spacingHorizontalXS,
    flexWrap: 'wrap',
  },
  tabButton: {
    border: 'none',
    borderRadius: tokens.borderRadiusSmall,
    paddingTop: '5px',
    paddingBottom: '5px',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightRegular,
    lineHeight: tokens.lineHeightBase200,
    fontFamily: 'inherit',
    cursor: 'pointer',
  },
  tabButtonActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  rowsStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    width: '100%',
  },
  archivedRowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  archivedTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  restoreButton: {
    flexShrink: 0,
  },
});

export function ArchivedItemsSection() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess, showError } = useAppToast();

  const [archivedTab, setArchivedTab] = useState<ArchivedTab>('accounts');
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const accountsQuery = useFinancialAccountsQuery();
  const cardsQuery = useCreditCardsQuery();
  const categoriesQuery = useCategoriesQuery();

  const unarchiveAccountMutation = useUnarchiveFinancialAccountMutation();
  const unarchiveCardMutation = useUnarchiveCreditCardMutation();
  const unarchiveCategoryMutation = useUnarchiveCategoryMutation();

  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const cards = cardsQuery.data ?? EMPTY_CARDS;
  const categories = categoriesQuery.data ?? EMPTY_CATEGORIES;

  const archivedAccounts = useMemo(() => accounts.filter((item) => item.archivedAt !== null), [accounts]);
  const archivedCards = useMemo(() => cards.filter((item) => item.archivedAt !== null), [cards]);
  const archivedCategories = useMemo(() => categories.filter((item) => item.archivedAt !== null), [categories]);

  const isLoading = accountsQuery.isPending || cardsQuery.isPending || categoriesQuery.isPending;
  const loadError =
    (accountsQuery.error ?? cardsQuery.error ?? categoriesQuery.error)
      ? resolveApiErrorMessage(
          accountsQuery.error ?? cardsQuery.error ?? categoriesQuery.error,
          'Erro ao carregar itens arquivados.',
        )
      : null;

  async function handleRestoreAccount(account: FinancialAccountDto) {
    setRestoringId(account.id);
    try {
      await unarchiveAccountMutation.mutateAsync(account.id);
      showSuccess(`Conta "${account.name}" desarquivada.`);
    } catch (error) {
      showError(resolveApiErrorMessage(error, 'Erro ao desarquivar conta.'));
    } finally {
      setRestoringId(null);
    }
  }

  async function handleRestoreCard(card: CreditCardDto) {
    setRestoringId(card.id);
    try {
      await unarchiveCardMutation.mutateAsync(card.id);
      showSuccess(`Cartão "${card.name}" desarquivado.`);
    } catch (error) {
      showError(resolveApiErrorMessage(error, 'Erro ao desarquivar cartão.'));
    } finally {
      setRestoringId(null);
    }
  }

  async function handleRestoreCategory(category: CategoryDto) {
    setRestoringId(category.id);
    try {
      await unarchiveCategoryMutation.mutateAsync(category.id);
      showSuccess(`Categoria "${category.name}" desarquivada.`);
    } catch (error) {
      showError(resolveApiErrorMessage(error, 'Erro ao desarquivar categoria.'));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <SectionCard
      title="Itens arquivados"
      subtitle="Visualize e restaure contas, cartões ou categorias arquivados anteriormente."
      ariaLabel="Itens arquivados"
      actions={
        <div className={styles.tabsGroup} role="tablist" aria-label="Tipo de item arquivado">
          <button
            type="button"
            role="tab"
            aria-selected={archivedTab === 'accounts'}
            className={mergeClasses(styles.tabButton, archivedTab === 'accounts' && styles.tabButtonActive)}
            onClick={() => setArchivedTab('accounts')}
          >
            Contas ({archivedAccounts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={archivedTab === 'cards'}
            className={mergeClasses(styles.tabButton, archivedTab === 'cards' && styles.tabButtonActive)}
            onClick={() => setArchivedTab('cards')}
          >
            Cartões ({archivedCards.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={archivedTab === 'categories'}
            className={mergeClasses(styles.tabButton, archivedTab === 'categories' && styles.tabButtonActive)}
            onClick={() => setArchivedTab('categories')}
          >
            Categorias ({archivedCategories.length})
          </button>
        </div>
      }
    >
      <div className={sharedStyles.divider} />

      {loadError ? (
        <MessageBar intent="error">
          <MessageBarBody>{loadError}</MessageBarBody>
        </MessageBar>
      ) : null}

      {isLoading ? (
        <LoadingState label="Carregando itens arquivados..." />
      ) : archivedTab === 'accounts' ? (
        archivedAccounts.length === 0 ? (
          <EmptyState message="Nenhuma conta arquivada no momento." />
        ) : (
          <div className={styles.rowsStack}>
            {archivedAccounts.map((account) => (
              <div key={account.id} className={sharedStyles.rowItem}>
                <div className={styles.archivedRowLeft}>
                  <BankLogo bankCode={account.bankCode} size={32} />
                  <div>
                    <div className={styles.archivedTitleRow}>
                      <span className={sharedStyles.rowTitle}>{account.name}</span>
                      <StatusBadge tone="neutral">Arquivada</StatusBadge>
                    </div>
                    <span className={sharedStyles.rowMeta}>
                      {BANK_LABELS[account.bankCode]} · {FINANCIAL_ACCOUNT_TYPE_LABELS[account.type]} · Saldo inicial:{' '}
                      {formatMoneyCents(account.initialBalanceCents, account.currencyCode)}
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
          <EmptyState message="Nenhum cartão arquivado no momento." />
        ) : (
          <div className={styles.rowsStack}>
            {archivedCards.map((card) => (
              <div key={card.id} className={sharedStyles.rowItem}>
                <div className={styles.archivedRowLeft}>
                  <CardBrandLogo brand={card.brand} size={26} />
                  <div>
                    <div className={styles.archivedTitleRow}>
                      <span className={sharedStyles.rowTitle}>{card.name}</span>
                      <StatusBadge tone="neutral">Arquivado</StatusBadge>
                    </div>
                    <span className={sharedStyles.rowMeta}>
                      {CARD_BRAND_LABELS[card.brand]} · Fecha dia {card.closingDay} · Vence dia {card.dueDay} ·{' '}
                      {card.currencyCode}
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
        <EmptyState message="Nenhuma categoria arquivada no momento." />
      ) : (
        <div className={styles.rowsStack}>
          {archivedCategories.map((category) => (
            <div key={category.id} className={sharedStyles.rowItem}>
              <div className={styles.archivedTitleRow}>
                <span className={sharedStyles.rowTitle}>{category.name}</span>
                <StatusBadge tone="neutral">Arquivada</StatusBadge>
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
    </SectionCard>
  );
}
