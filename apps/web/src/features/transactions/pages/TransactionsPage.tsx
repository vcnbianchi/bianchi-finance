import {
  DEFAULT_CURRENCY_CODE,
  formatIsoDateBr,
  formatMoneyCents,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type PaginationDto,
  type StatementDto,
  type TransactionDto,
  type TransactionSummaryDto,
} from '@bianchi-finance/shared';
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  AddRegular,
  ArrowUndoRegular,
  ChevronLeftRegular,
  ChevronRightRegular,
  DeleteRegular,
  EditRegular,
  MoreVerticalRegular,
  PeopleRegular,
  ReceiptRegular,
} from '@fluentui/react-icons';
import { useEffect, useMemo, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { TRANSACTION_TYPE_META, hasAnyActiveFilter } from '../../../shared/model/financeMetadata.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import {
  ConfirmDialog,
  EmptyState,
  InstallmentBadgeButton,
  LoadingState,
  PageHeader,
  SectionCard,
  StatCard,
  StatusBadge,
  type StatusBadgeTone,
} from '../../../shared/ui/index.js';
import { useFinancialAccountsQuery } from '../../accounts/index.js';
import { useCategoriesQuery } from '../../categories/index.js';
import { useCreditCardsQuery, useStatementsByCards } from '../../credit-cards/index.js';
import { ShareTransactionDialog } from '../../sharing/index.js';
import { ExpenseAdjustmentDialog } from '../components/ExpenseAdjustmentDialog.js';
import { InstallmentPurchaseDetailsDialog } from '../components/InstallmentPurchaseDetailsDialog.js';
import { TransactionFiltersBar } from '../components/TransactionFiltersBar.js';
import { TransactionFormDialog } from '../components/TransactionFormDialog.js';
import { useTransactionSearchParams } from '../hooks/useTransactionSearchParams.js';
import { useDeleteTransactionMutation, useTransactionsListQuery } from '../hooks/useTransactions.js';

const EMPTY_ACCOUNTS: FinancialAccountDto[] = [];
const EMPTY_CARDS: CreditCardDto[] = [];
const EMPTY_CATEGORIES: CategoryDto[] = [];
const EMPTY_ITEMS: TransactionDto[] = [];

const EMPTY_SUMMARY: TransactionSummaryDto = {
  currencyCode: DEFAULT_CURRENCY_CODE,
  totalIncomeCents: 0,
  totalExpenseCents: 0,
  netBalanceCents: 0,
  totalTransfersCents: 0,
  totalStatementPaymentsCents: 0,
};

const EMPTY_PAGINATION: PaginationDto = {
  page: 1,
  pageSize: 20,
  totalItems: 0,
  totalPages: 1,
};

const BADGE_TONE_BY_TYPE: Record<'income' | 'expense' | 'transfer' | 'payment', StatusBadgeTone> = {
  income: 'success',
  expense: 'danger',
  transfer: 'brand',
  payment: 'neutral',
};

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
    flex: 1,
  },
  rowTitleLine: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  rowRight: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexShrink: 0,
  },
  amountColumn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
  },
  amountText: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
    whiteSpace: 'nowrap',
  },
  amountIncome: {
    color: tokens.colorStatusSuccessForeground1,
  },
  amountExpense: {
    color: tokens.colorStatusDangerForeground1,
  },
  amountNeutral: {
    color: tokens.colorNeutralForeground2,
  },
  paginationRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalXS,
  },
  paginationButtons: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
});

export function TransactionsPage() {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const toast = useAppToast();

  const { filters, queryFilters, page, patchFilters, clearFilters, setPage } = useTransactionSearchParams();

  const accountsQuery = useFinancialAccountsQuery();
  const cardsQuery = useCreditCardsQuery();
  const categoriesQuery = useCategoriesQuery();

  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const creditCards = cardsQuery.data ?? EMPTY_CARDS;
  const categories = categoriesQuery.data ?? EMPTY_CATEGORIES;

  const cardIds = useMemo(() => creditCards.map((c) => c.id), [creditCards]);
  const { statementsByCard } = useStatementsByCards(cardIds);

  const txQuery = useTransactionsListQuery({
    startDate: queryFilters.startDate || undefined,
    endDate: queryFilters.endDate || undefined,
    type: queryFilters.type || undefined,
    financialAccountId: queryFilters.financialAccountId || undefined,
    creditCardId: queryFilters.creditCardId || undefined,
    statementId: queryFilters.statementId || undefined,
    categoryId: queryFilters.categoryId || undefined,
    search: queryFilters.search || undefined,
    page,
    pageSize: 20,
  });

  const deleteMutation = useDeleteTransactionMutation();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);
  const [deletingTx, setDeletingTx] = useState<TransactionDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [sharingTx, setSharingTx] = useState<TransactionDto | null>(null);
  const [adjustingTx, setAdjustingTx] = useState<TransactionDto | null>(null);
  const [selectedInstallmentView, setSelectedInstallmentView] = useState<{
    installmentPurchaseId: string;
    transactionId: string;
  } | null>(null);

  const items = txQuery.data?.transactions ?? EMPTY_ITEMS;
  const summary = txQuery.data?.summary ?? EMPTY_SUMMARY;
  const pagination = txQuery.data?.pagination ?? EMPTY_PAGINATION;

  useEffect(() => {
    if (txQuery.data && txQuery.data.pagination.page > txQuery.data.pagination.totalPages) {
      setPage(txQuery.data.pagination.totalPages);
    }
  }, [txQuery.data, setPage]);

  const accountNameById = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const cardNameById = useMemo(() => new Map(creditCards.map((c) => [c.id, c.name])), [creditCards]);
  const categoryNameById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const statementById = useMemo(() => {
    const map = new Map<string, StatementDto>();
    for (const list of Object.values(statementsByCard)) {
      for (const stmt of list) {
        map.set(stmt.id, stmt);
      }
    }
    return map;
  }, [statementsByCard]);

  const filterStatementOptions = useMemo(() => {
    if (filters.creditCardId) {
      return statementsByCard[filters.creditCardId] ?? [];
    }
    return Object.values(statementsByCard).flat();
  }, [filters.creditCardId, statementsByCard]);

  const activeFilters = hasAnyActiveFilter(filters);
  const isInitialLoading =
    accountsQuery.isPending || cardsQuery.isPending || categoriesQuery.isPending || txQuery.isPending;
  const loadError = txQuery.error ?? accountsQuery.error ?? cardsQuery.error ?? categoriesQuery.error;

  async function handleConfirmDelete() {
    if (!deletingTx) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync({ id: deletingTx.id, creditCardId: deletingTx.creditCardId });
      setDeletingTx(null);
      toast.showSuccess('Transação excluída com sucesso.');
    } catch (error) {
      setDeleteError(resolveApiErrorMessage(error, 'Erro ao excluir transação.'));
    }
  }

  function formatTransactionMeta(tx: TransactionDto): string {
    const parts = [formatIsoDateBr(tx.occurredOn)];

    if (tx.type === 'transfer') {
      const origin = accountNameById.get(tx.financialAccountId ?? '') ?? 'Origem';
      const dest = accountNameById.get(tx.destinationFinancialAccountId ?? '') ?? 'Destino';
      parts.push(`${origin} → ${dest}`);
      return parts.join(' · ');
    }

    if (tx.type === 'statement_payment') {
      const payer = accountNameById.get(tx.financialAccountId ?? '') ?? 'Conta';
      const stmt = tx.statementId ? statementById.get(tx.statementId) : undefined;
      const cardName = cardNameById.get(tx.creditCardId ?? stmt?.creditCardId ?? '') ?? 'Cartão';
      const stmtText = stmt ? `Fatura ${String(stmt.referenceMonth).padStart(2, '0')}/${stmt.referenceYear}` : 'Fatura';
      parts.push(`${payer} → ${cardName} (${stmtText})`);
      return parts.join(' · ');
    }

    if (tx.financialAccountId) {
      parts.push(accountNameById.get(tx.financialAccountId) ?? 'Conta');
    } else if (tx.statementId) {
      const stmt = statementById.get(tx.statementId);
      const cardName = cardNameById.get(tx.creditCardId ?? stmt?.creditCardId ?? '') ?? 'Cartão';
      parts.push(
        stmt ? `${cardName} · Fatura ${String(stmt.referenceMonth).padStart(2, '0')}/${stmt.referenceYear}` : cardName,
      );
    }

    parts.push(tx.categoryId ? (categoryNameById.get(tx.categoryId) ?? 'Categoria') : 'Sem categoria');
    return parts.join(' · ');
  }

  const amountToneClass = {
    income: styles.amountIncome,
    expense: styles.amountExpense,
    transfer: styles.amountNeutral,
    payment: styles.amountNeutral,
  } as const;

  const transferNote =
    summary.totalTransfersCents > 0 || summary.totalStatementPaymentsCents > 0
      ? `Transferências (${formatMoneyCents(summary.totalTransfersCents, summary.currencyCode)}) e pagamentos de fatura (${formatMoneyCents(summary.totalStatementPaymentsCents, summary.currencyCode)}) não alteram receitas/despesas.`
      : undefined;

  return (
    <>
      <PageHeader
        title="Transações"
        subtitle="Registre receitas, despesas, transferências e pagamentos de fatura em BRL sem dupla contagem."
        actions={
          <Button
            appearance="primary"
            icon={<AddRegular />}
            className={pageStyles.primaryButton}
            onClick={() => {
              setEditingTx(null);
              setIsDialogOpen(true);
            }}
          >
            Nova transação
          </Button>
        }
      />

      <section className={pageStyles.summaryGrid} aria-label="Resumo das transações filtradas">
        <StatCard
          label="Receitas (filtro atual)"
          value={formatMoneyCents(summary.totalIncomeCents, summary.currencyCode)}
          tone="success"
        />
        <StatCard
          label="Despesas (filtro atual)"
          value={formatMoneyCents(summary.totalExpenseCents, summary.currencyCode)}
          tone="danger"
        />
        <StatCard
          label="Balanço líquido"
          value={formatMoneyCents(summary.netBalanceCents, summary.currencyCode)}
          note={transferNote}
        />
      </section>

      <TransactionFiltersBar
        filters={filters}
        totalItems={pagination.totalItems}
        accounts={accounts}
        creditCards={creditCards}
        categories={categories}
        statementOptions={filterStatementOptions}
        accountNameById={accountNameById}
        cardNameById={cardNameById}
        categoryNameById={categoryNameById}
        statementById={statementById}
        onPatchFilters={patchFilters}
        onClearFilters={clearFilters}
      />

      {loadError ? (
        <MessageBar intent="error">
          <MessageBarBody>{resolveApiErrorMessage(loadError, 'Erro ao carregar transações.')}</MessageBarBody>
        </MessageBar>
      ) : null}

      <SectionCard ariaLabel="Lista de transações">
        {isInitialLoading ? (
          <LoadingState label="Carregando transações..." />
        ) : items.length === 0 ? (
          <EmptyState
            message={
              activeFilters
                ? 'Nenhuma transação encontrada para os filtros selecionados.'
                : 'Nenhuma transação cadastrada ainda. Clique em "Nova transação" para começar.'
            }
          />
        ) : (
          <>
            {items.map((tx) => {
              const meta = TRANSACTION_TYPE_META[tx.type];
              return (
                <div key={tx.id} className={pageStyles.rowItem}>
                  <div className={styles.rowLeft}>
                    <div className={styles.rowTitleLine}>
                      <span className={pageStyles.rowTitle}>{tx.description}</span>
                      <StatusBadge tone={BADGE_TONE_BY_TYPE[meta.tone]}>{meta.label}</StatusBadge>
                      {tx.splitRule ? <StatusBadge tone="brand">Compartilhada</StatusBadge> : null}
                      {tx.installmentPurchaseId && tx.installmentNumber && tx.totalInstallments ? (
                        <InstallmentBadgeButton
                          installmentNumber={tx.installmentNumber}
                          totalInstallments={tx.totalInstallments}
                          onClick={() =>
                            setSelectedInstallmentView({
                              installmentPurchaseId: tx.installmentPurchaseId!,
                              transactionId: tx.id,
                            })
                          }
                        />
                      ) : null}
                    </div>
                    <span className={pageStyles.rowMeta}>{formatTransactionMeta(tx)}</span>
                  </div>

                  <div className={styles.rowRight}>
                    <div className={styles.amountColumn}>
                      <span className={mergeClasses(styles.amountText, amountToneClass[meta.tone])}>
                        {meta.amountPrefix}
                        {formatMoneyCents(tx.amountCents, tx.currencyCode)}
                      </span>
                      {tx.type === 'expense' &&
                      ((tx.refundedAmountCents ?? 0) > 0 || (tx.reimbursedAmountCents ?? 0) > 0) ? (
                        <span className={pageStyles.rowMeta}>
                          Líquido:{' '}
                          <strong>
                            {formatMoneyCents(
                              tx.netAmountCents ??
                                Math.max(
                                  0,
                                  tx.amountCents - (tx.refundedAmountCents ?? 0) - (tx.reimbursedAmountCents ?? 0),
                                ),
                              tx.currencyCode,
                            )}
                          </strong>
                        </span>
                      ) : null}
                    </div>

                    <Menu>
                      <MenuTrigger disableButtonEnhancement>
                        <Button
                          appearance="secondary"
                          className={pageStyles.actionMenuButton}
                          icon={<MoreVerticalRegular />}
                          aria-label={`Ações para ${tx.description}`}
                        />
                      </MenuTrigger>
                      <MenuPopover className={pageStyles.actionPopover}>
                        <MenuList>
                          {tx.installmentPurchaseId ? (
                            <MenuItem
                              icon={<ReceiptRegular />}
                              onClick={() =>
                                setSelectedInstallmentView({
                                  installmentPurchaseId: tx.installmentPurchaseId!,
                                  transactionId: tx.id,
                                })
                              }
                            >
                              Ver compra parcelada
                            </MenuItem>
                          ) : null}
                          {(tx.type === 'expense' || tx.type === 'income') && !tx.splitRule ? (
                            <MenuItem icon={<PeopleRegular />} onClick={() => setSharingTx(tx)}>
                              Compartilhar
                            </MenuItem>
                          ) : null}
                          {tx.type === 'expense' ? (
                            <MenuItem icon={<ArrowUndoRegular />} onClick={() => setAdjustingTx(tx)}>
                              Estorno / Reembolso
                            </MenuItem>
                          ) : null}
                          <MenuItem
                            icon={<EditRegular />}
                            onClick={() => {
                              setEditingTx(tx);
                              setIsDialogOpen(true);
                            }}
                          >
                            Editar
                          </MenuItem>
                          {!tx.installmentPurchaseId ? (
                            <MenuItem
                              className={pageStyles.dangerMenuItem}
                              icon={<DeleteRegular />}
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingTx(tx);
                              }}
                            >
                              Excluir
                            </MenuItem>
                          ) : null}
                        </MenuList>
                      </MenuPopover>
                    </Menu>
                  </div>
                </div>
              );
            })}

            {pagination.totalPages > 1 ? (
              <div className={styles.paginationRow}>
                <span className={pageStyles.rowMeta}>
                  Página {pagination.page} de {pagination.totalPages}
                </span>
                <div className={styles.paginationButtons}>
                  <Button
                    appearance="secondary"
                    icon={<ChevronLeftRegular />}
                    disabled={pagination.page <= 1}
                    onClick={() => setPage(pagination.page - 1)}
                  >
                    Anterior
                  </Button>
                  <Button
                    appearance="secondary"
                    icon={<ChevronRightRegular />}
                    iconPosition="after"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setPage(pagination.page + 1)}
                  >
                    Próxima
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </SectionCard>

      <TransactionFormDialog
        open={isDialogOpen}
        editingTx={editingTx}
        accounts={accounts}
        creditCards={creditCards}
        categories={categories}
        statementsByCard={statementsByCard}
        statementById={statementById}
        onClose={() => setIsDialogOpen(false)}
        onSaved={() => toast.showSuccess(editingTx ? 'Transação atualizada.' : 'Transação registrada.')}
      />

      <ShareTransactionDialog
        transaction={sharingTx}
        onClose={() => setSharingTx(null)}
        onShared={() => toast.showSuccess('Convites de compartilhamento enviados.')}
      />

      <ExpenseAdjustmentDialog
        transaction={adjustingTx}
        accounts={accounts}
        creditCards={creditCards}
        onClose={() => setAdjustingTx(null)}
        onSaved={() => toast.showSuccess('Ajuste de despesa registrado com sucesso.')}
      />

      <InstallmentPurchaseDetailsDialog
        installmentPurchaseId={selectedInstallmentView?.installmentPurchaseId ?? null}
        highlightedTransactionId={selectedInstallmentView?.transactionId ?? null}
        cardNameById={cardNameById}
        categoryNameById={categoryNameById}
        onClose={() => setSelectedInstallmentView(null)}
        onDeleted={() => toast.showSuccess('Compra parcelada excluída.')}
      />

      <ConfirmDialog
        open={deletingTx !== null}
        title="Excluir Transação"
        confirmLabel="Excluir"
        confirmIcon={<DeleteRegular />}
        danger
        isSubmitting={deleteMutation.isPending}
        errorMessage={deleteError}
        onClose={() => setDeletingTx(null)}
        onConfirm={handleConfirmDelete}
        description={
          deletingTx
            ? `Tem certeza que deseja excluir "${deletingTx.description}" (${formatMoneyCents(deletingTx.amountCents, deletingTx.currencyCode)})? Os saldos das contas e faturas afetadas serão recalculados automaticamente.`
            : undefined
        }
      />
    </>
  );
}
