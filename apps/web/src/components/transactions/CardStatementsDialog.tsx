import {
  formatCentsBrl,
  formatIsoDateBr,
  type CategoryDto,
  type CreditCardDto,
  type StatementDto,
  type TransactionDto,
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
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import { DismissRegular } from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  listCardStatements,
  listCategories,
  listTransactions,
} from '../../services/ledgerClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';
import { InstallmentBadgeButton } from './InstallmentBadgeButton.js';
import { InstallmentPurchaseDetailsDialog } from './InstallmentPurchaseDetailsDialog.js';
import { STATEMENT_STATUS_LABELS, TRANSACTION_TYPE_META } from './transactionMetadata.js';

const STATEMENT_TX_PAGE_SIZE = 100;

const useStyles = makeStyles({
  dialogCompact: {
    maxWidth: '560px',
  },
  statementBadge: {
    borderRadius: '4px',
    paddingTop: '3px',
    paddingBottom: '3px',
    paddingLeft: '10px',
    paddingRight: '10px',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
    flexShrink: 0,
  },
  statementBadgeOpen: {
    backgroundColor: '#EBF3FC',
    border: '1px solid #B4D6FA',
    color: '#0F6CBD',
  },
  statementBadgeNeutral: {
    backgroundColor: '#F5F5F5',
    border: '1px solid #E0E0E0',
    color: '#616161',
  },
  statementRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '14px',
    paddingRight: '14px',
    borderRadius: '6px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
  },
  statementRowHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
  },
  statementRowActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexShrink: 0,
  },
  statementTxList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    borderTop: '1px solid #E0E0E0',
    paddingTop: '8px',
  },
  statementTxItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #EDEBE9',
    borderRadius: '4px',
    paddingTop: '6px',
    paddingBottom: '6px',
    paddingLeft: '10px',
    paddingRight: '10px',
  },
  statementTxLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  paymentBadge: {
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '6px',
    paddingRight: '6px',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '16px',
    backgroundColor: '#DFF6DD',
    color: '#107C10',
  },
  expenseAmount: {
    color: '#B10E1C',
  },
  paymentAmount: {
    color: '#107C10',
  },
});

interface CardStatementsDialogProps {
  card: CreditCardDto | null;
  csrfToken: string | null;
  cardNameById: Map<string, string>;
  onClose: () => void;
  onCardStatementsChanged: () => Promise<void>;
}

export function CardStatementsDialog({
  card,
  csrfToken,
  cardNameById,
  onClose,
  onCardStatementsChanged,
}: CardStatementsDialogProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [statements, setStatements] = useState<StatementDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isLoadingStatements, setIsLoadingStatements] = useState(false);
  const [statementsError, setStatementsError] = useState<string | null>(null);

  const [expandedStatementId, setExpandedStatementId] = useState<string | null>(null);
  const [statementTxs, setStatementTxs] = useState<TransactionDto[]>([]);
  const [statementTxTotalItems, setStatementTxTotalItems] = useState(0);
  const [isLoadingStatementTxs, setIsLoadingStatementTxs] = useState(false);
  const [statementTxsError, setStatementTxsError] = useState<string | null>(null);

  const [selectedInstallmentView, setSelectedInstallmentView] = useState<{
    installmentPurchaseId: string;
    transactionId: string;
  } | null>(null);

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const loadStatements = useCallback(async (cardId: string) => {
    setIsLoadingStatements(true);
    setStatementsError(null);
    try {
      const [stmtsData, catsData] = await Promise.all([
        listCardStatements(cardId),
        listCategories(),
      ]);
      setStatements(stmtsData);
      setCategories(catsData);
    } catch (error) {
      setStatementsError(error instanceof Error ? error.message : 'Erro ao carregar faturas.');
    } finally {
      setIsLoadingStatements(false);
    }
  }, []);

  useEffect(() => {
    if (!card) {
      setStatements([]);
      setExpandedStatementId(null);
      setStatementTxs([]);
      setStatementTxTotalItems(0);
      setStatementsError(null);
      setStatementTxsError(null);
      return;
    }
    setExpandedStatementId(null);
    void loadStatements(card.id);
  }, [card, loadStatements]);

  useEffect(() => {
    if (!card || !expandedStatementId) {
      setStatementTxs([]);
      setStatementTxTotalItems(0);
      setStatementTxsError(null);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setIsLoadingStatementTxs(true);
    setStatementTxsError(null);

    listTransactions(
      {
        creditCardId: card.id,
        statementId: expandedStatementId,
        pageSize: STATEMENT_TX_PAGE_SIZE,
      },
      controller.signal,
    )
      .then((data) => {
        if (!active) return;
        setStatementTxs(data.transactions);
        setStatementTxTotalItems(data.pagination.totalItems);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatementTxs([]);
        setStatementTxTotalItems(0);
        setStatementTxsError(
          error instanceof Error ? error.message : 'Erro ao carregar lançamentos da fatura.',
        );
      })
      .finally(() => {
        if (active) setIsLoadingStatementTxs(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [card, expandedStatementId]);

  return (
    <>
      <Dialog open={card !== null} onOpenChange={(_ev, data) => !data.open && onClose()}>
        <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={onClose}
                />
              }
            >
              Faturas — {card?.name}
            </DialogTitle>
            <DialogContent>
              <div className={sharedStyles.formGrid}>
                {statementsError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{statementsError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                {isLoadingStatements ? (
                  <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
                    <Spinner label="Carregando faturas..." />
                  </div>
                ) : statements.length === 0 ? (
                  <Body1>Nenhuma fatura registrada para este cartão.</Body1>
                ) : (
                  statements.map((stmt) => {
                    const isExpanded = expandedStatementId === stmt.id;
                    return (
                      <div key={stmt.id} className={styles.statementRow}>
                        <div className={styles.statementRowHeader}>
                          <div>
                            <div className={sharedStyles.rowTitle}>
                              Fatura {String(stmt.referenceMonth).padStart(2, '0')}/
                              {stmt.referenceYear}
                            </div>
                            <div className={sharedStyles.rowMeta}>
                              Fecha em {formatIsoDateBr(stmt.closingDate)} · Vence em{' '}
                              {formatIsoDateBr(stmt.dueDate)} · Compras:{' '}
                              {formatCentsBrl(stmt.totalExpensesCents)} · Pago:{' '}
                              {formatCentsBrl(stmt.paidAmountCents)} · Em aberto:{' '}
                              {formatCentsBrl(stmt.remainingBalanceCents)}
                            </div>
                          </div>
                          <div className={styles.statementRowActions}>
                            <Button
                              appearance="subtle"
                              size="small"
                              onClick={() => setExpandedStatementId(isExpanded ? null : stmt.id)}
                            >
                              {isExpanded ? 'Ocultar' : 'Lançamentos'}
                            </Button>
                            <span
                              className={mergeClasses(
                                styles.statementBadge,
                                stmt.status === 'open'
                                  ? styles.statementBadgeOpen
                                  : styles.statementBadgeNeutral,
                              )}
                            >
                              {STATEMENT_STATUS_LABELS[stmt.status]}
                            </span>
                          </div>
                        </div>

                        {isExpanded ? (
                          <div className={styles.statementTxList}>
                            {statementTxsError ? (
                              <MessageBar intent="error">
                                <MessageBarBody>{statementTxsError}</MessageBarBody>
                              </MessageBar>
                            ) : isLoadingStatementTxs ? (
                              <Spinner size="tiny" label="Carregando lançamentos..." />
                            ) : statementTxs.length === 0 ? (
                              <span className={sharedStyles.rowMeta}>
                                Nenhum lançamento nesta fatura.
                              </span>
                            ) : (
                              <>
                                {statementTxs.map((tx) => {
                                  const isPayment = tx.type === 'statement_payment';
                                  const meta = TRANSACTION_TYPE_META[tx.type];
                                  return (
                                    <div key={tx.id} className={styles.statementTxItem}>
                                      <div className={styles.statementTxLeft}>
                                        <span className={sharedStyles.rowTitle}>
                                          {tx.description}
                                        </span>
                                        <span className={sharedStyles.rowMeta}>
                                          {formatIsoDateBr(tx.occurredOn)}
                                        </span>
                                        {isPayment ? (
                                          <span className={styles.paymentBadge}>{meta.label}</span>
                                        ) : null}
                                        {tx.installmentPurchaseId &&
                                        tx.installmentNumber &&
                                        tx.totalInstallments ? (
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
                                      <span
                                        className={mergeClasses(
                                          sharedStyles.rowTitle,
                                          isPayment ? styles.paymentAmount : styles.expenseAmount,
                                        )}
                                      >
                                        {isPayment ? '+ ' : '- '}
                                        {formatCentsBrl(tx.amountCents)}
                                      </span>
                                    </div>
                                  );
                                })}

                                {statementTxTotalItems > statementTxs.length ? (
                                  <span className={sharedStyles.rowMeta}>
                                    Exibindo os {statementTxs.length} lançamentos mais recentes de{' '}
                                    {statementTxTotalItems}. Use a tela Transações para ver todos.
                                  </span>
                                ) : null}
                              </>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="primary" onClick={onClose}>
                Fechar
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <InstallmentPurchaseDetailsDialog
        installmentPurchaseId={selectedInstallmentView?.installmentPurchaseId ?? null}
        highlightedTransactionId={selectedInstallmentView?.transactionId ?? null}
        csrfToken={csrfToken}
        cardNameById={cardNameById}
        categoryNameById={categoryNameById}
        onClose={() => setSelectedInstallmentView(null)}
        onDeleted={async () => {
          if (card) {
            setExpandedStatementId(null);
            await loadStatements(card.id);
          }
          await onCardStatementsChanged();
        }}
      />
    </>
  );
}
