import {
  formatCentsBrl,
  formatIsoDateBr,
  type InstallmentPurchaseDetailResponse,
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
import { DeleteRegular, DismissRegular } from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import {
  deleteInstallmentPurchase,
  getInstallmentPurchase,
} from '../../services/ledgerClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';
import { STATEMENT_STATUS_LABELS } from './transactionMetadata.js';

const useStyles = makeStyles({
  summaryBox: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    padding: '14px',
  },
  summaryItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  summaryLabel: {
    fontSize: '11px',
    color: '#616161',
    lineHeight: '14px',
  },
  summaryValue: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#242424',
    lineHeight: '18px',
  },
  installmentsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    maxHeight: '300px',
    overflowY: 'auto',
  },
  installmentRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '12px',
    paddingRight: '12px',
    borderRadius: '6px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
  },
  installmentRowHighlighted: {
    backgroundColor: '#EBF3FC',
    border: '1px solid #B4D6FA',
  },
  installmentRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexShrink: 0,
  },
  statusBadge: {
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '8px',
    paddingRight: '8px',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '16px',
    backgroundColor: '#EDEBE9',
    color: '#424242',
  },
  statusBadgeOpen: {
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
  },
  statusBadgePaid: {
    backgroundColor: '#DFF6DD',
    color: '#107C10',
  },
});

interface InstallmentPurchaseDetailsDialogProps {
  installmentPurchaseId: string | null;
  highlightedTransactionId?: string | null;
  csrfToken: string | null;
  cardNameById?: Map<string, string>;
  categoryNameById?: Map<string, string>;
  onClose: () => void;
  onDeleted?: (creditCardId: string) => Promise<void>;
}

export function InstallmentPurchaseDetailsDialog({
  installmentPurchaseId,
  highlightedTransactionId,
  csrfToken,
  cardNameById,
  categoryNameById,
  onClose,
  onDeleted,
}: InstallmentPurchaseDetailsDialogProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [detail, setDetail] = useState<InstallmentPurchaseDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!installmentPurchaseId) {
      setDetail(null);
      setConfirmingDelete(false);
      setErrorMessage(null);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setIsLoading(true);
    setErrorMessage(null);
    setConfirmingDelete(false);

    getInstallmentPurchase(installmentPurchaseId, controller.signal)
      .then((data) => {
        if (!active) return;
        setDetail(data);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setErrorMessage(
          error instanceof Error ? error.message : 'Erro ao carregar detalhes do parcelamento.',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [installmentPurchaseId]);

  async function handleDeletePurchase() {
    if (!detail) return;
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      const cardId = detail.installmentPurchase.creditCardId;
      await deleteInstallmentPurchase(detail.installmentPurchase.id, csrfToken);
      onClose();
      if (onDeleted) {
        await onDeleted(cardId);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Erro ao excluir compra parcelada.',
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <Dialog open={installmentPurchaseId !== null} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={sharedStyles.dialogSurface}>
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
            Detalhes da Compra Parcelada
          </DialogTitle>
          <DialogContent>
            <div className={sharedStyles.formGrid}>
              {errorMessage ? (
                <MessageBar intent="error">
                  <MessageBarBody>{errorMessage}</MessageBarBody>
                </MessageBar>
              ) : null}

              {isLoading ? (
                <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
                  <Spinner label="Carregando compra parcelada..." />
                </div>
              ) : detail ? (
                <>
                  <div className={styles.summaryBox}>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Descrição</span>
                      <span className={styles.summaryValue}>
                        {detail.installmentPurchase.description}
                      </span>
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
                          ? (categoryNameById?.get(detail.installmentPurchase.categoryId) ??
                            'Categoria')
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
                            <div className={sharedStyles.rowTitle}>
                              Parcela {item.installmentNumber}/{item.totalInstallments}
                            </div>
                            <div className={sharedStyles.rowMeta}>
                              Fatura {String(item.referenceMonth).padStart(2, '0')}/
                              {item.referenceYear} · Vence {formatIsoDateBr(item.dueDate)}
                            </div>
                          </div>

                          <div className={styles.installmentRight}>
                            <span className={sharedStyles.rowTitle}>
                              {formatCentsBrl(item.amountCents)}
                            </span>
                            <span
                              className={mergeClasses(
                                styles.statusBadge,
                                item.statementStatus === 'open' && styles.statusBadgeOpen,
                                item.statementStatus === 'paid' && styles.statusBadgePaid,
                              )}
                            >
                              {STATEMENT_STATUS_LABELS[item.statementStatus]}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {confirmingDelete ? (
                    <MessageBar intent="warning">
                      <MessageBarBody>
                        Excluir esta compra parcelada removerá todas as{' '}
                        {detail.installmentPurchase.totalInstallments} parcelas das respectivas
                        faturas. Deseja confirmar?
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
              <Button
                appearance="secondary"
                icon={<DeleteRegular />}
                onClick={() => setConfirmingDelete(true)}
              >
                Excluir compra parcelada
              </Button>
            ) : null}
            {detail && confirmingDelete ? (
              <Button
                appearance="primary"
                className={sharedStyles.dangerButton}
                icon={<DeleteRegular />}
                disabled={isDeleting}
                onClick={() => void handleDeletePurchase()}
              >
                {isDeleting ? 'Excluindo...' : 'Confirmar exclusão'}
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
