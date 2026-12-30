import { formatIsoDateBr, formatMoneyCents, type CreditCardDto, type StatementDto } from '@bianchi-finance/shared';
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
  tokens,
} from '@fluentui/react-components';
import { DismissRegular, OpenRegular } from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import {
  STATEMENT_STATUS_LABELS,
  STATEMENT_STATUS_TONES,
  TRANSACTION_TYPE_META,
} from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { InstallmentBadgeButton, LoadingState, StatusBadge } from '../../../shared/ui/index.js';
import { useCardStatementsQuery, useStatementTransactionsQuery } from '../hooks/useCreditCards.js';

const EMPTY_STATEMENTS: StatementDto[] = [];

const useStyles = makeStyles({
  dialogCompact: {
    maxWidth: '580px',
  },
  statementRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  statementRowHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexWrap: 'wrap',
  },
  statementRowActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
  },
  statementTxList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingTop: tokens.spacingVerticalS,
  },
  statementTxItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusSmall,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
  },
  statementTxLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  expenseAmount: {
    color: tokens.colorStatusDangerForeground1,
  },
  paymentAmount: {
    color: tokens.colorStatusSuccessForeground1,
  },
  statementFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
    paddingTop: tokens.spacingVerticalXXS,
  },
});

interface CardStatementsDialogProps {
  card: CreditCardDto | null;
  onClose: () => void;
}

export function CardStatementsDialog({ card, onClose }: CardStatementsDialogProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const navigate = useNavigate();

  const [expandedStatementId, setExpandedStatementId] = useState<string | null>(null);

  useEffect(() => {
    setExpandedStatementId(null);
  }, [card?.id]);

  const statementsQuery = useCardStatementsQuery(card?.id ?? null);
  const statementTxsQuery = useStatementTransactionsQuery(card?.id ?? null, expandedStatementId);

  const statements = statementsQuery.data ?? EMPTY_STATEMENTS;
  const statementTxs = statementTxsQuery.data?.transactions ?? [];
  const statementTxTotalItems = statementTxsQuery.data?.pagination.totalItems ?? 0;

  const statementsError = statementsQuery.isError
    ? resolveApiErrorMessage(statementsQuery.error, 'Erro ao carregar faturas.')
    : null;
  const statementTxsError = statementTxsQuery.isError
    ? resolveApiErrorMessage(statementTxsQuery.error, 'Erro ao carregar lançamentos da fatura.')
    : null;

  function openInTransactions(statementId: string) {
    if (!card) return;
    const params = new URLSearchParams({
      creditCardId: card.id,
      statementId,
    });
    onClose();
    navigate(`/transactions?${params.toString()}`);
  }

  return (
    <Dialog open={card !== null} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
        <DialogBody>
          <DialogTitle
            action={<Button appearance="subtle" aria-label="Fechar" icon={<DismissRegular />} onClick={onClose} />}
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

              {statementsQuery.isPending ? (
                <LoadingState label="Carregando faturas..." />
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
                            Fatura {String(stmt.referenceMonth).padStart(2, '0')}/{stmt.referenceYear}
                          </div>
                          <div className={sharedStyles.rowMeta}>
                            Fecha em {formatIsoDateBr(stmt.closingDate)} · Vence em {formatIsoDateBr(stmt.dueDate)} ·
                            Compras: {formatMoneyCents(stmt.totalExpensesCents, stmt.currencyCode)} · Pago:{' '}
                            {formatMoneyCents(stmt.paidAmountCents, stmt.currencyCode)} · Em aberto:{' '}
                            {formatMoneyCents(stmt.remainingBalanceCents, stmt.currencyCode)}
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
                          <StatusBadge tone={STATEMENT_STATUS_TONES[stmt.status]}>
                            {STATEMENT_STATUS_LABELS[stmt.status]}
                          </StatusBadge>
                        </div>
                      </div>

                      {isExpanded ? (
                        <div className={styles.statementTxList}>
                          {statementTxsError ? (
                            <MessageBar intent="error">
                              <MessageBarBody>{statementTxsError}</MessageBarBody>
                            </MessageBar>
                          ) : statementTxsQuery.isPending ? (
                            <Spinner size="tiny" label="Carregando lançamentos..." />
                          ) : statementTxs.length === 0 ? (
                            <span className={sharedStyles.rowMeta}>Nenhum lançamento nesta fatura.</span>
                          ) : (
                            <>
                              {statementTxs.map((tx) => {
                                const isPayment = tx.type === 'statement_payment';
                                const meta = TRANSACTION_TYPE_META[tx.type];
                                return (
                                  <div key={tx.id} className={styles.statementTxItem}>
                                    <div className={styles.statementTxLeft}>
                                      <span className={sharedStyles.rowTitle}>{tx.description}</span>
                                      <span className={sharedStyles.rowMeta}>{formatIsoDateBr(tx.occurredOn)}</span>
                                      {isPayment ? <StatusBadge tone="success">{meta.label}</StatusBadge> : null}
                                      {tx.installmentPurchaseId && tx.installmentNumber && tx.totalInstallments ? (
                                        <InstallmentBadgeButton
                                          installmentNumber={tx.installmentNumber}
                                          totalInstallments={tx.totalInstallments}
                                          onClick={() => openInTransactions(stmt.id)}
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
                                      {formatMoneyCents(tx.amountCents, tx.currencyCode)}
                                    </span>
                                  </div>
                                );
                              })}

                              <div className={styles.statementFooter}>
                                {statementTxTotalItems > statementTxs.length ? (
                                  <span className={sharedStyles.rowMeta}>
                                    Exibindo os {statementTxs.length} lançamentos mais recentes de{' '}
                                    {statementTxTotalItems}.
                                  </span>
                                ) : (
                                  <span />
                                )}
                                <Button
                                  appearance="subtle"
                                  size="small"
                                  icon={<OpenRegular />}
                                  onClick={() => openInTransactions(stmt.id)}
                                >
                                  Ver em Transações
                                </Button>
                              </div>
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
  );
}
