import { formatCentsBrl, formatIsoDateBr } from '@bianchi-finance/shared';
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
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { DeleteRegular, DismissRegular } from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { STATEMENT_STATUS_LABELS } from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { LoadingState, StatusBadge } from '../../../shared/ui/index.js';
import { useDeleteInstallmentPurchaseMutation, useInstallmentPurchaseDetailQuery } from '../hooks/useTransactions.js';

const useStyles = makeStyles({
  summaryBox: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalM,
  },
  summaryItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  summaryLabel: {
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
    lineHeight: tokens.lineHeightBase100,
  },
  summaryValue: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    lineHeight: tokens.lineHeightBase300,
  },
  installmentsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    maxHeight: '300px',
    overflowY: 'auto',
  },
  installmentRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  installmentRowHighlighted: {
    backgroundColor: tokens.colorBrandBackground2,
    border: `1px solid ${tokens.colorBrandStroke2}`,
  },
  installmentRight: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
  },
});

export interface InstallmentPurchaseDetailsDialogProps {
  installmentPurchaseId: string | null;
  highlightedTransactionId?: string | null;
  cardNameById?: Map<string, string>;
  categoryNameById?: Map<string, string>;
  onClose: () => void;
  onDeleted?: () => void;
}

export function InstallmentPurchaseDetailsDialog({
  installmentPurchaseId,
  highlightedTransactionId,
  cardNameById,
  categoryNameById,
  onClose,
  onDeleted,
}: InstallmentPurchaseDetailsDialogProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();

  const detailQuery = useInstallmentPurchaseDetailQuery(installmentPurchaseId);
  const deleteMutation = useDeleteInstallmentPurchaseMutation();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingDelete(false);
    setDeleteError(null);
  }, [installmentPurchaseId]);

  const detail = detailQuery.data ?? null;

  async function handleDeletePurchase() {
    if (!detail) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync({
        id: detail.installmentPurchase.id,
        creditCardId: detail.installmentPurchase.creditCardId,
      });
      onClose();
      onDeleted?.();
    } catch (error) {
      setDeleteError(resolveApiErrorMessage(error, 'Erro ao excluir compra parcelada.'));
    }
  }

  return (
    <Dialog open={installmentPurchaseId !== null} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface className={pageStyles.dialogSurface}>
        <DialogBody>
          <DialogTitle
            action={<Button appearance="subtle" aria-label="Fechar" icon={<DismissRegular />} onClick={onClose} />}
          >
            Detalhes da Compra Parcelada
          </DialogTitle>
          <DialogContent>
            <div className={pageStyles.formGrid}>
              {deleteError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{deleteError}</MessageBarBody>
                </MessageBar>
              ) : null}

              {detailQuery.isError ? (
                <MessageBar intent="error">
                  <MessageBarBody>
                    {resolveApiErrorMessage(detailQuery.error, 'Erro ao carregar detalhes do parcelamento.')}
                  </MessageBarBody>
                </MessageBar>
              ) : null}

              {detailQuery.isPending ? (
                <LoadingState label="Carregando compra parcelada..." />
              ) : detail ? (
                <>
                  <div className={styles.summaryBox}>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Descrição</span>
                      <span className={styles.summaryValue}>{detail.installmentPurchase.description}</span>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Valor total</span>
                      <span className={styles.summaryValue}>
                        {formatCentsBrl(detail.installmentPurchase.totalAmountCents)} (
                        {detail.installmentPurchase.totalInstallments}x)
                      </span>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Data da compra</span>
                      <span className={styles.summaryValue}>
                        {formatIsoDateBr(detail.installmentPurchase.purchaseDate)}
                      </span>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Cartão / Categoria</span>
                      <span className={styles.summaryValue}>
                        {cardNameById?.get(detail.installmentPurchase.creditCardId) ?? 'Cartão'} ·{' '}
                        {detail.installmentPurchase.categoryId
                          ? (categoryNameById?.get(detail.installmentPurchase.categoryId) ?? 'Categoria')
                          : 'Sem categoria'}
                      </span>
                    </div>
                  </div>

                  <div className={styles.installmentsList} aria-label="Parcelas da compra">
                    {detail.installments.map((item) => {
                      const isHighlighted = highlightedTransactionId === item.transactionId;
                      return (
                        <div
                          key={item.transactionId}
                          className={mergeClasses(
                            styles.installmentRow,
                            isHighlighted && styles.installmentRowHighlighted,
                          )}
                        >
                          <div>
                            <div className={pageStyles.rowTitle}>
                              Parcela {item.installmentNumber}/{item.totalInstallments}
                            </div>
                            <div className={pageStyles.rowMeta}>
                              Fatura {String(item.referenceMonth).padStart(2, '0')}/{item.referenceYear} · Vence{' '}
                              {formatIsoDateBr(item.dueDate)}
                            </div>
                          </div>

                          <div className={styles.installmentRight}>
                            <span className={pageStyles.rowTitle}>{formatCentsBrl(item.amountCents)}</span>
                            <StatusBadge
                              tone={
                                item.statementStatus === 'open'
                                  ? 'brand'
                                  : item.statementStatus === 'paid'
                                    ? 'success'
                                    : 'neutral'
                              }
                            >
                              {STATEMENT_STATUS_LABELS[item.statementStatus]}
                            </StatusBadge>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {confirmingDelete ? (
                    <MessageBar intent="warning">
                      <MessageBarBody>
                        Excluir esta compra parcelada removerá todas as {detail.installmentPurchase.totalInstallments}{' '}
                        parcelas das respectivas faturas. Deseja confirmar?
                      </MessageBarBody>
                    </MessageBar>
                  ) : null}
                </>
              ) : (
                <Body1>Compra parcelada não encontrada.</Body1>
              )}
            </div>
          </DialogContent>
          <DialogActions>
            {detail && !confirmingDelete ? (
              <Button appearance="secondary" icon={<DeleteRegular />} onClick={() => setConfirmingDelete(true)}>
                Excluir compra parcelada
              </Button>
            ) : null}
            {detail && confirmingDelete ? (
              <Button
                appearance="primary"
                className={pageStyles.dangerButton}
                icon={<DeleteRegular />}
                disabled={deleteMutation.isPending}
                onClick={() => void handleDeletePurchase()}
              >
                {deleteMutation.isPending ? 'Excluindo...' : 'Confirmar exclusão'}
              </Button>
            ) : null}
            <Button appearance="primary" onClick={onClose}>
              Fechar
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
