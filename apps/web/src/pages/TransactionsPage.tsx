import {
  formatCentsBrl,
  formatIsoDateBr,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type PaginationDto,
  type StatementDto,
  type TransactionDto,
  type TransactionSummaryDto,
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
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import {
  AddRegular,
  ArrowUndoRegular,
  ChevronLeftRegular,
  ChevronRightRegular,
  DeleteRegular,
  DismissRegular,
  EditRegular,
  MoreVerticalRegular,
  PeopleRegular,
  ReceiptRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShareTransactionDialog } from '../components/sharing/ShareTransactionDialog.js';
import { ExpenseAdjustmentDialog } from '../components/transactions/ExpenseAdjustmentDialog.js';
import { InstallmentBadgeButton } from '../components/transactions/InstallmentBadgeButton.js';
import { InstallmentPurchaseDetailsDialog } from '../components/transactions/InstallmentPurchaseDetailsDialog.js';
import { TransactionFiltersBar } from '../components/transactions/TransactionFiltersBar.js';
import { TransactionFormDialog } from '../components/transactions/TransactionFormDialog.js';
import {
  INITIAL_TRANSACTION_FILTERS,
  TRANSACTION_TYPE_META,
  hasAnyActiveFilter,
  type TransactionFilterState,
} from '../components/transactions/transactionMetadata.js';
import {
  deleteTransaction,
  listCardStatements,
  listCategories,
  listCreditCards,
  listFinancialAccounts,
  listTransactions,
} from '../services/ledgerClient.js';
import { useLedgerPageStyles } from '../styles/ledgerPageStyles.js';

const EMPTY_SUMMARY: TransactionSummaryDto = {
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

const SEARCH_DEBOUNCE_MS = 250;

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0,
    flex: 1,
  },
  rowTitleLine: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  rowRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flexShrink: 0,
  },
  amountText: {
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '18px',
    whiteSpace: 'nowrap',
  },
  amountIncome: {
    color: '#107C10',
  },
  amountExpense: {
    color: '#B10E1C',
  },
  amountNeutral: {
    color: '#424242',
  },
  typeBadge: {
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '8px',
    paddingRight: '8px',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '16px',
  },
  badgeIncome: {
    backgroundColor: '#DFF6DD',
    color: '#107C10',
  },
  badgeExpense: {
    backgroundColor: '#FDE7E9',
    color: '#B10E1C',
  },
  badgeTransfer: {
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
  },
  badgePayment: {
    backgroundColor: '#EDEBE9',
    color: '#424242',
  },
  paginationRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
    paddingTop: '4px',
  },
  paginationButtons: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
});

interface TransactionsPageProps {
  csrfToken: string | null;
}

export function TransactionsPage({ csrfToken }: TransactionsPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [accounts, setAccounts] = useState<FinancialAccountDto[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCardDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [statementsByCard, setStatementsByCard] = useState<Record<string, StatementDto[]>>({});

  const [items, setItems] = useState<TransactionDto[]>([]);
  const [summary, setSummary] = useState<TransactionSummaryDto>(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState<PaginationDto>(EMPTY_PAGINATION);
  const [hasLoadedInitialRefs, setHasLoadedInitialRefs] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [filters, setFilters] = useState<TransactionFilterState>(INITIAL_TRANSACTION_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);

  const [deletingTx, setDeletingTx] = useState<TransactionDto | null>(null);
  const [sharingTx, setSharingTx] = useState<TransactionDto | null>(null);
  const [adjustingTx, setAdjustingTx] = useState<TransactionDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [selectedInstallmentView, setSelectedInstallmentView] = useState<{
    installmentPurchaseId: string;
    transactionId: string;
  } | null>(null);

  // Debounce text search so typing does not fire a DB query on every keystroke.
  useEffect(() => {
    const trimmed = filters.search.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [filters.search, debouncedSearch]);

  const loadInitialReferenceData = useCallback(async () => {
    try {
      const [acctData, cardData, catData] = await Promise.all([
        listFinancialAccounts(),
        listCreditCards(),
        listCategories(),
      ]);
      setAccounts(acctData);
      setCreditCards(cardData);
      setCategories(catData);

      const statementEntries = await Promise.all(
        cardData.map(async (card) => {
          try {
            const stmts = await listCardStatements(card.id);
            return [card.id, stmts] as const;
          } catch {
            return [card.id, [] as StatementDto[]] as const;
          }
        }),
      );
      setStatementsByCard(Object.fromEntries(statementEntries));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Erro ao carregar contas, cartões e categorias.',
      );
    } finally {
      setHasLoadedInitialRefs(true);
    }
  }, []);

  const refreshAfterMutation = useCallback(async (affectedCardIds: string[]) => {
    setReloadNonce((n) => n + 1);
    try {
      const [acctData, ...cardStmtEntries] = await Promise.all([
        listFinancialAccounts(),
        ...affectedCardIds.map(async (cardId) => {
          try {
            const stmts = await listCardStatements(cardId);
            return [cardId, stmts] as const;
          } catch {
            return null;
          }
        }),
      ]);
      setAccounts(acctData);

      const validEntries = cardStmtEntries.filter(
        (entry): entry is readonly [string, StatementDto[]] => entry !== null,
      );
      if (validEntries.length > 0) {
        setStatementsByCard((prev) => ({
          ...prev,
          ...Object.fromEntries(validEntries),
        }));
      }
    } catch {
      // Balance refresh failure should not hide the updated transaction list.
    }
  }, []);

  useEffect(() => {
    void loadInitialReferenceData();
  }, [loadInitialReferenceData]);

  // Abort in-flight list requests when filters/page change so slower older responses cannot overwrite newer ones.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    setIsLoadingList(true);
    setErrorMessage(null);

    listTransactions(
      {
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
        type: filters.type || undefined,
        financialAccountId: filters.financialAccountId || undefined,
        creditCardId: filters.creditCardId || undefined,
        statementId: filters.statementId || undefined,
        categoryId: filters.categoryId || undefined,
        search: debouncedSearch || undefined,
        page,
        pageSize: 20,
      },
      controller.signal,
    )
      .then((data) => {
        if (!active) return;
        setItems(data.transactions);
        setSummary(data.summary);
        setPagination(data.pagination);
        if (data.pagination.page > data.pagination.totalPages) {
          setPage(data.pagination.totalPages);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setErrorMessage(error instanceof Error ? error.message : 'Erro ao carregar transações.');
      })
      .finally(() => {
        if (active) {
          setIsLoadingList(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    filters.startDate,
    filters.endDate,
    filters.type,
    filters.financialAccountId,
    filters.creditCardId,
    filters.statementId,
    filters.categoryId,
    debouncedSearch,
    page,
    reloadNonce,
  ]);

  const accountNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts],
  );
  const cardNameById = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c.name])),
    [creditCards],
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );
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

  function handlePatchFilters(patch: Partial<TransactionFilterState>) {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }

  function handleClearFilters() {
    setFilters(INITIAL_TRANSACTION_FILTERS);
    setDebouncedSearch('');
    setPage(1);
  }

  async function handleConfirmDelete() {
    if (!deletingTx) return;
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      const affectedCardIds = deletingTx.creditCardId ? [deletingTx.creditCardId] : [];
      await deleteTransaction(deletingTx.id, csrfToken);
      setDeletingTx(null);
      await refreshAfterMutation(affectedCardIds);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao excluir transação.');
    } finally {
      setIsDeleting(false);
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
      const stmtText = stmt
        ? `Fatura ${String(stmt.referenceMonth).padStart(2, '0')}/${stmt.referenceYear}`
        : 'Fatura';
      parts.push(`${payer} → ${cardName} (${stmtText})`);
      return parts.join(' · ');
    }

    if (tx.financialAccountId) {
      parts.push(accountNameById.get(tx.financialAccountId) ?? 'Conta');
    } else if (tx.statementId) {
      const stmt = statementById.get(tx.statementId);
      const cardName = cardNameById.get(tx.creditCardId ?? stmt?.creditCardId ?? '') ?? 'Cartão';
      parts.push(
        stmt
          ? `${cardName} · Fatura ${String(stmt.referenceMonth).padStart(2, '0')}/${stmt.referenceYear}`
          : cardName,
      );
    }

    parts.push(tx.categoryId ? (categoryNameById.get(tx.categoryId) ?? 'Categoria') : 'Sem categoria');
    return parts.join(' · ');
  }

  const badgeToneClass = {
    income: styles.badgeIncome,
    expense: styles.badgeExpense,
    transfer: styles.badgeTransfer,
    payment: styles.badgePayment,
  } as const;

  const amountToneClass = {
    income: styles.amountIncome,
    expense: styles.amountExpense,
    transfer: styles.amountNeutral,
    payment: styles.amountNeutral,
  } as const;

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Transações</h1>
          <span className={sharedStyles.pageSubtitle}>
            Registre receitas, despesas, transferências e pagamentos de fatura em BRL sem dupla
            contagem.
          </span>
        </div>

        <Button
          appearance="primary"
          icon={<AddRegular />}
          className={sharedStyles.primaryButton}
          onClick={() => {
            setEditingTx(null);
            setIsDialogOpen(true);
          }}
        >
          Nova transação
        </Button>
      </div>

      <section className={sharedStyles.summaryGrid} aria-label="Resumo das transações filtradas">
        <div className={sharedStyles.summaryCard}>
          <span className={sharedStyles.summaryLabel}>Receitas (filtro atual)</span>
          <span className={mergeClasses(sharedStyles.summaryValue, sharedStyles.summaryIncome)}>
            {formatCentsBrl(summary.totalIncomeCents)}
          </span>
        </div>
        <div className={sharedStyles.summaryCard}>
          <span className={sharedStyles.summaryLabel}>Despesas (filtro atual)</span>
          <span className={mergeClasses(sharedStyles.summaryValue, sharedStyles.summaryExpense)}>
            {formatCentsBrl(summary.totalExpenseCents)}
          </span>
        </div>
        <div className={sharedStyles.summaryCard}>
          <span className={sharedStyles.summaryLabel}>Balanço líquido</span>
          <span className={sharedStyles.summaryValue}>{formatCentsBrl(summary.netBalanceCents)}</span>
          {summary.totalTransfersCents > 0 || summary.totalStatementPaymentsCents > 0 ? (
            <span className={sharedStyles.summaryNote}>
              Transferências ({formatCentsBrl(summary.totalTransfersCents)}) e pagamentos de fatura (
              {formatCentsBrl(summary.totalStatementPaymentsCents)}) não alteram receitas/despesas.
            </span>
          ) : null}
        </div>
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
        onPatchFilters={handlePatchFilters}
        onClearFilters={handleClearFilters}
      />

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <section className={sharedStyles.listCard} aria-label="Lista de transações">
        {!hasLoadedInitialRefs || isLoadingList ? (
          <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
            <Spinner label="Carregando transações..." />
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#616161' }}>
            <Body1>
              {activeFilters
                ? 'Nenhuma transação encontrada para os filtros selecionados.'
                : 'Nenhuma transação cadastrada ainda. Clique em "Nova transação" para começar.'}
            </Body1>
          </div>
        ) : (
          <>
            {items.map((tx) => {
              const meta = TRANSACTION_TYPE_META[tx.type];
              return (
                <div key={tx.id} className={sharedStyles.rowItem}>
                  <div className={styles.rowLeft}>
                    <div className={styles.rowTitleLine}>
                      <span className={sharedStyles.rowTitle}>{tx.description}</span>
                      <span className={mergeClasses(styles.typeBadge, badgeToneClass[meta.tone])}>
                        {meta.label}
                      </span>
                      {tx.splitRule ? (
                        <span className={sharedStyles.infoBadge}>Compartilhada</span>
                      ) : null}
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
                    <span className={sharedStyles.rowMeta}>{formatTransactionMeta(tx)}</span>
                  </div>

                  <div className={styles.rowRight}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                      <span className={mergeClasses(styles.amountText, amountToneClass[meta.tone])}>
                        {meta.amountPrefix}
                        {formatCentsBrl(tx.amountCents)}
                      </span>
                      {tx.type === 'expense' &&
                      ((tx.refundedAmountCents ?? 0) > 0 || (tx.reimbursedAmountCents ?? 0) > 0) ? (
                        <span className={sharedStyles.rowMeta}>
                          Líquido:{' '}
                          <strong>
                            {formatCentsBrl(
                              tx.netAmountCents ??
                                Math.max(
                                  0,
                                  tx.amountCents -
                                    (tx.refundedAmountCents ?? 0) -
                                    (tx.reimbursedAmountCents ?? 0),
                                ),
                            )}
                          </strong>
                        </span>
                      ) : null}
                    </div>

                    <Menu>
                      <MenuTrigger disableButtonEnhancement>
                        <Button
                          appearance="secondary"
                          className={sharedStyles.actionMenuButton}
                          icon={<MoreVerticalRegular />}
                          aria-label={`Ações para ${tx.description}`}
                        />
                      </MenuTrigger>
                      <MenuPopover className={sharedStyles.actionPopover}>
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
                            <MenuItem
                              icon={<PeopleRegular />}
                              onClick={() => setSharingTx(tx)}
                            >
                              Compartilhar
                            </MenuItem>
                          ) : null}
                          {tx.type === 'expense' ? (
                            <MenuItem
                              icon={<ArrowUndoRegular />}
                              onClick={() => setAdjustingTx(tx)}
                            >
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
                              className={sharedStyles.dangerMenuItem}
                              icon={<DeleteRegular style={{ color: '#B10E1C' }} />}
                              onClick={() => setDeletingTx(tx)}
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
                <span className={sharedStyles.rowMeta}>
                  Página {pagination.page} de {pagination.totalPages}
                </span>
                <div className={styles.paginationButtons}>
                  <Button
                    appearance="secondary"
                    icon={<ChevronLeftRegular />}
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    appearance="secondary"
                    icon={<ChevronRightRegular />}
                    iconPosition="after"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  >
                    Próxima
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <TransactionFormDialog
        open={isDialogOpen}
        editingTx={editingTx}
        csrfToken={csrfToken}
        accounts={accounts}
        creditCards={creditCards}
        categories={categories}
        statementsByCard={statementsByCard}
        statementById={statementById}
        onClose={() => setIsDialogOpen(false)}
        onSaved={refreshAfterMutation}
      />

      <ShareTransactionDialog
        transaction={sharingTx}
        csrfToken={csrfToken}
        onClose={() => setSharingTx(null)}
        onShared={() => setReloadNonce((n) => n + 1)}
      />

      <ExpenseAdjustmentDialog
        transaction={adjustingTx}
        accounts={accounts}
        creditCards={creditCards}
        csrfToken={csrfToken}
        onClose={() => setAdjustingTx(null)}
        onSaved={refreshAfterMutation}
      />

      <InstallmentPurchaseDetailsDialog
        installmentPurchaseId={selectedInstallmentView?.installmentPurchaseId ?? null}
        highlightedTransactionId={selectedInstallmentView?.transactionId ?? null}
        csrfToken={csrfToken}
        cardNameById={cardNameById}
        categoryNameById={categoryNameById}
        onClose={() => setSelectedInstallmentView(null)}
        onDeleted={async (cardId) => {
          await refreshAfterMutation([cardId]);
        }}
      />

      <Dialog
        open={deletingTx !== null}
        onOpenChange={(_ev, data) => {
          if (!data.open) {
            setDeletingTx(null);
          }
        }}
      >
        <DialogSurface className={sharedStyles.dialogSurface}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={() => setDeletingTx(null)}
                />
              }
            >
              Excluir Transação
            </DialogTitle>
            <DialogContent>
              <Body1>
                Tem certeza que deseja excluir <strong>{deletingTx?.description}</strong> (
                {deletingTx ? formatCentsBrl(deletingTx.amountCents) : ''})? Os saldos das contas
                e faturas afetadas serão recalculados automaticamente.
              </Body1>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setDeletingTx(null)}>
                Cancelar
              </Button>
              <Button
                appearance="primary"
                className={sharedStyles.dangerButton}
                icon={<DeleteRegular />}
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? 'Excluindo...' : 'Excluir'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
