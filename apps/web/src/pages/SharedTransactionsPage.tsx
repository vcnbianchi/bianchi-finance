import {
  INVITATION_STATUS_LABELS,
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULE_LABELS,
  VISIBILITY_SCOPE_LABELS,
  formatCentsBrl,
  formatIsoDateBr,
  type CategoryDto,
  type FinancialAccountDto,
  type ParticipantBalanceDto,
  type SettlementDto,
  type ShareInvitationDto,
  type SharedParticipantSummaryDto,
  type SharedTransactionOwnerViewDto,
  type SharedTransactionViewDto,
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
  CheckmarkRegular,
  DeleteRegular,
  DismissRegular,
  EditRegular,
  HistoryRegular,
  MoneyRegular,
  PersonDeleteRegular,
  TagRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EditSharedTransactionDialog,
  type EditableSharedTransaction,
} from '../components/sharing/EditSharedTransactionDialog.js';
import { LinkSettlementAccountDialog } from '../components/sharing/LinkSettlementAccountDialog.js';
import { MyShareMetadataDialog } from '../components/sharing/MyShareMetadataDialog.js';
import { RecordSettlementDialog } from '../components/sharing/RecordSettlementDialog.js';
import { SharedAuditHistoryDialog } from '../components/sharing/SharedAuditHistoryDialog.js';
import { AuthApiError } from '../services/authClient.js';
import { listCategories, listFinancialAccounts } from '../services/ledgerClient.js';
import {
  acceptShareInvitation,
  cancelSharedTransaction,
  declineShareInvitation,
  fetchSharedBalances,
  listShareInvitations,
  listSharedTransactions,
  reconfirmSharedTransaction,
  removeSharedParticipant,
} from '../services/sharingClient.js';
import { useLedgerPageStyles } from '../styles/ledgerPageStyles.js';

const useStyles = makeStyles({
  badgesRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  cardBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    minWidth: 0,
    flex: 1,
  },
  participantsList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
    marginTop: '4px',
  },
  participantChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    color: '#424242',
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '4px',
    padding: '3px 8px',
  },
  actionsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexShrink: 0,
    flexWrap: 'wrap',
  },
  emptyState: {
    color: '#616161',
    fontSize: '13px',
  },
  cancelledRow: {
    opacity: 0.78,
  },
  cancelledBadge: {
    fontSize: '11px',
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: '4px',
    backgroundColor: '#FDE7E9',
    color: '#A4262C',
  },
});

interface SharedTransactionsPageProps {
  csrfToken: string | null;
}

export function SharedTransactionsPage({ csrfToken }: SharedTransactionsPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [invitations, setInvitations] = useState<ShareInvitationDto[]>([]);
  const [sharedTransactions, setSharedTransactions] = useState<SharedTransactionViewDto[]>([]);
  const [participantBalances, setParticipantBalances] = useState<ParticipantBalanceDto[]>([]);
  const [settlementsList, setSettlementsList] = useState<SettlementDto[]>([]);
  const [totalReceivableCents, setTotalReceivableCents] = useState(0);
  const [totalPayableCents, setTotalPayableCents] = useState(0);
  const [accounts, setAccounts] = useState<FinancialAccountDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    intent: 'success' | 'error';
    message: string;
  } | null>(null);

  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [reconfirmingId, setReconfirmingId] = useState<string | null>(null);
  const [myShareTarget, setMyShareTarget] = useState<SharedTransactionViewDto | null>(null);
  const [editTarget, setEditTarget] = useState<EditableSharedTransaction | null>(null);
  const [auditTarget, setAuditTarget] = useState<SharedTransactionViewDto | null>(null);
  const [settlementTarget, setSettlementTarget] = useState<ParticipantBalanceDto | null>(null);
  const [linkAccountSettlement, setLinkAccountSettlement] = useState<SettlementDto | null>(null);

  const [removeTarget, setRemoveTarget] = useState<{
    transaction: SharedTransactionOwnerViewDto;
    participant: SharedParticipantSummaryDto;
  } | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<SharedTransactionOwnerViewDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [invList, txList, balancesData, catList, accountList] = await Promise.all([
        listShareInvitations(signal),
        listSharedTransactions(signal),
        fetchSharedBalances(signal),
        listCategories(signal),
        listFinancialAccounts(signal),
      ]);
      if (signal?.aborted) return;
      setInvitations(invList);
      setSharedTransactions(txList);
      setParticipantBalances(balancesData.balances);
      setSettlementsList(balancesData.settlements);
      setTotalReceivableCents(balancesData.totalReceivableCents);
      setTotalPayableCents(balancesData.totalPayableCents);
      setCategories(catList);
      setAccounts(accountList);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setLoadError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível carregar convites e transações compartilhadas.',
      );
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const activeCategories = useMemo(() => categories.filter((c) => !c.archivedAt), [categories]);
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const accountNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts],
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const pendingReconfirmationCount = useMemo(
    () =>
      sharedTransactions.filter(
        (tx) => !tx.cancelledAt && tx.myShare.invitationStatus === 'pending_reconfirmation',
      ).length,
    [sharedTransactions],
  );

  const handleRespondInvitation = async (
    invitation: ShareInvitationDto,
    decision: 'accept' | 'decline',
  ) => {
    setRespondingId(invitation.shareId);
    setFeedback(null);
    try {
      if (decision === 'accept') {
        await acceptShareInvitation(invitation.shareId, csrfToken);
        setFeedback({
          intent: 'success',
          message: `Convite para "${invitation.description}" aceito. Sua cota já aparece na lista abaixo.`,
        });
      } else {
        await declineShareInvitation(invitation.shareId, csrfToken);
        setFeedback({
          intent: 'success',
          message: `Convite para "${invitation.description}" recusado.`,
        });
      }
      void loadData();
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError ? err.message : 'Não foi possível responder ao convite.',
      });
    } finally {
      setRespondingId(null);
    }
  };

  const handleReconfirm = async (tx: SharedTransactionViewDto) => {
    setReconfirmingId(tx.id);
    setFeedback(null);
    try {
      const updated = await reconfirmSharedTransaction(tx.id, csrfToken);
      setSharedTransactions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedback({
        intent: 'success',
        message: `Alteração em "${tx.description}" reconfirmada com sucesso.`,
      });
      void loadData();
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível reconfirmar a alteração.',
      });
    } finally {
      setReconfirmingId(null);
    }
  };

  const handleConfirmRemoveParticipant = async () => {
    if (!removeTarget) return;
    setIsRemoving(true);
    setRemoveError(null);
    try {
      const updated = await removeSharedParticipant(
        removeTarget.transaction.id,
        removeTarget.participant.shareId,
        csrfToken,
      );
      setSharedTransactions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedback({
        intent: 'success',
        message: `Participante "${removeTarget.participant.displayName}" removido e divisão recalculada atomicamente.`,
      });
      setRemoveTarget(null);
      void loadData();
    } catch (err) {
      setRemoveError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível remover o participante.',
      );
    } finally {
      setIsRemoving(false);
    }
  };

  const handleConfirmCancelTransaction = async () => {
    if (!cancelTarget) return;
    setIsCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelSharedTransaction(
        cancelTarget.id,
        cancelReason.trim() || null,
        csrfToken,
      );
      setSharedTransactions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedback({
        intent: 'success',
        message: `Transação compartilhada "${cancelTarget.description}" cancelada logicamente.`,
      });
      setCancelTarget(null);
      setCancelReason('');
      void loadData();
    } catch (err) {
      setCancelError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível cancelar a transação compartilhada.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Compartilhadas</h1>
          <span className={sharedStyles.pageSubtitle}>
            Gerencie convites pendentes, reconfirmações, histórico de alterações e suas cotas em
            transações compartilhadas com privacidade garantida no servidor.
          </span>
        </div>
      </div>

      {pendingReconfirmationCount > 0 && (
        <MessageBar intent="warning">
          <MessageBarBody>
            Você possui <strong>{pendingReconfirmationCount}</strong> transação(ões) compartilhada(s)
            alterada(s) após o aceite aguardando sua reconfirmação. Seu saldo anterior permanece
            inalterado até você confirmar.
          </MessageBarBody>
        </MessageBar>
      )}

      {feedback && (
        <MessageBar intent={feedback.intent}>
          <MessageBarBody>{feedback.message}</MessageBarBody>
        </MessageBar>
      )}

      {isLoading ? (
        <Spinner label="Carregando transações compartilhadas..." />
      ) : loadError ? (
        <MessageBar intent="error">
          <MessageBarBody>
            {loadError}{' '}
            <Button appearance="transparent" size="small" onClick={() => void loadData()}>
              Tentar novamente
            </Button>
          </MessageBarBody>
        </MessageBar>
      ) : (
        <>
          <section className={sharedStyles.summaryGrid} aria-label="Resumo de saldos entre participantes">
            <div className={sharedStyles.summaryCard}>
              <span className={sharedStyles.summaryLabel}>Total a receber</span>
              <span className={mergeClasses(sharedStyles.summaryValue, sharedStyles.summaryIncome)}>
                {formatCentsBrl(totalReceivableCents)}
              </span>
              <span className={sharedStyles.summaryNote}>
                Cotas aceitas que outros participantes devem a você
              </span>
            </div>
            <div className={sharedStyles.summaryCard}>
              <span className={sharedStyles.summaryLabel}>Total a pagar</span>
              <span className={mergeClasses(sharedStyles.summaryValue, sharedStyles.summaryExpense)}>
                {formatCentsBrl(totalPayableCents)}
              </span>
              <span className={sharedStyles.summaryNote}>
                Cotas aceitas que você deve a outros participantes
              </span>
            </div>
          </section>

          <section className={sharedStyles.listCard} aria-label="Saldos entre participantes">
            <div className={sharedStyles.headerRow}>
              <span className={sharedStyles.rowTitle}>
                Saldos entre participantes ({participantBalances.length})
              </span>
            </div>

            {participantBalances.length === 0 ? (
              <Body1 className={styles.emptyState}>
                Nenhum saldo pendente entre participantes. Quando você dividir despesas ou receitas
                aceitas, os valores a pagar e a receber aparecerão aqui.
              </Body1>
            ) : (
              participantBalances.map((balance) => {
                const isReceivable = balance.netBalanceCents > 0;
                return (
                  <div key={balance.counterpartyUserId} className={sharedStyles.rowItem}>
                    <div className={styles.cardBody}>
                      <div className={styles.badgesRow}>
                        <span className={sharedStyles.rowTitle}>{balance.counterpartyName}</span>
                        <span
                          className={
                            isReceivable ? sharedStyles.infoBadge : sharedStyles.warningBadge
                          }
                        >
                          {isReceivable ? 'A receber' : 'A pagar'}
                        </span>
                      </div>
                      <span className={sharedStyles.rowMeta}>
                        Saldo líquido:{' '}
                        <strong>{formatCentsBrl(Math.abs(balance.netBalanceCents))}</strong>
                      </span>
                    </div>
                    <div className={styles.actionsRow}>
                      <Button
                        appearance="primary"
                        size="small"
                        icon={<MoneyRegular />}
                        onClick={() => setSettlementTarget(balance)}
                      >
                        Registrar acerto
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          {settlementsList.length > 0 && (
            <section className={sharedStyles.listCard} aria-label="Histórico de acertos de contas">
              <div className={sharedStyles.headerRow}>
                <span className={sharedStyles.rowTitle}>
                  Acertos registrados ({settlementsList.length})
                </span>
              </div>
              {settlementsList.map((settlement) => (
                <div key={settlement.id} className={sharedStyles.rowItem}>
                  <div className={styles.cardBody}>
                    <div className={styles.badgesRow}>
                      <span className={sharedStyles.rowTitle}>
                        {settlement.direction === 'pay'
                          ? `Pago para ${settlement.counterpartyName}`
                          : `Recebido de ${settlement.counterpartyName}`}
                      </span>
                      <span className={sharedStyles.infoBadge}>
                        {formatCentsBrl(settlement.amountCents)}
                      </span>
                    </div>
                    <span className={sharedStyles.rowMeta}>
                      Data: {formatIsoDateBr(settlement.settledOn)} · Minha conta:{' '}
                      <strong>
                        {settlement.myFinancialAccountId
                          ? (accountNameById.get(settlement.myFinancialAccountId) ?? 'Conta vinculada')
                          : 'Não vinculada'}
                      </strong>
                      {settlement.notes ? ` · ${settlement.notes}` : ''}
                    </span>
                  </div>
                  <div className={styles.actionsRow}>
                    <Button
                      appearance="secondary"
                      size="small"
                      onClick={() => setLinkAccountSettlement(settlement)}
                    >
                      {settlement.myFinancialAccountId ? 'Alterar conta' : 'Vincular conta'}
                    </Button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className={sharedStyles.listCard} aria-label="Convites pendentes">
            <div className={sharedStyles.headerRow}>
              <span className={sharedStyles.rowTitle}>
                Convites pendentes ({invitations.length})
              </span>
            </div>

            {invitations.length === 0 ? (
              <Body1 className={styles.emptyState}>
                Nenhum convite pendente no momento. Transações compartilhadas por outras pessoas
                aparecem aqui antes de impactarem sua visão financeira.
              </Body1>
            ) : (
              invitations.map((inv) => (
                <div key={inv.shareId} className={sharedStyles.rowItem}>
                  <div className={styles.cardBody}>
                    <div className={styles.badgesRow}>
                      <span className={sharedStyles.rowTitle}>{inv.description}</span>
                      <span className={sharedStyles.infoBadge}>
                        {PARTICIPANT_ROLE_LABELS[inv.role]}
                      </span>
                      <span className={sharedStyles.warningBadge}>
                        {VISIBILITY_SCOPE_LABELS[inv.visibilityScope]}
                      </span>
                    </div>
                    <span className={sharedStyles.rowMeta}>
                      Compartilhado por {inv.sharedBy.name} • Data:{' '}
                      {formatIsoDateBr(inv.occurredOn)} • Sua cota:{' '}
                      <strong>{formatCentsBrl(inv.myShareAmountCents)}</strong>
                      {inv.visibilityScope === 'full'
                        ? ` • Total: ${formatCentsBrl(inv.totalAmountCents)} (${SPLIT_RULE_LABELS[inv.splitRule]})`
                        : ''}
                    </span>

                    {inv.visibilityScope === 'full' && inv.participants.length > 0 && (
                      <div className={styles.participantsList}>
                        {inv.participants.map((p) => (
                          <span key={p.shareId} className={styles.participantChip}>
                            {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]} •{' '}
                            {formatCentsBrl(p.shareAmountCents)})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className={styles.actionsRow}>
                    <Button
                      appearance="primary"
                      size="small"
                      icon={<CheckmarkRegular />}
                      disabled={respondingId === inv.shareId}
                      onClick={() => void handleRespondInvitation(inv, 'accept')}
                    >
                      Aceitar
                    </Button>
                    <Button
                      appearance="secondary"
                      size="small"
                      icon={<DismissRegular />}
                      disabled={respondingId === inv.shareId}
                      onClick={() => void handleRespondInvitation(inv, 'decline')}
                    >
                      Recusar
                    </Button>
                  </div>
                </div>
              ))
            )}
          </section>

          <section className={sharedStyles.listCard} aria-label="Transações compartilhadas">
            <div className={sharedStyles.headerRow}>
              <span className={sharedStyles.rowTitle}>
                Transações compartilhadas ({sharedTransactions.length})
              </span>
            </div>

            {sharedTransactions.length === 0 ? (
              <Body1 className={styles.emptyState}>
                Nenhuma transação compartilhada ativa. Você pode compartilhar qualquer receita ou
                despesa na tela de Transações.
              </Body1>
            ) : (
              sharedTransactions.map((tx) => {
                const isCancelled = tx.cancelledAt !== null;
                const needsReconfirm =
                  !isCancelled && tx.myShare.invitationStatus === 'pending_reconfirmation';
                const canEditShared =
                  !isCancelled &&
                  !needsReconfirm &&
                  (tx.viewerRole === 'owner' || tx.viewerRole === 'editor');
                const myCatName = tx.myShare.categoryId
                  ? (categoryNameById.get(tx.myShare.categoryId) ?? 'Categoria')
                  : 'Sem categoria';

                return (
                  <div
                    key={tx.id}
                    className={`${sharedStyles.rowItem} ${isCancelled ? styles.cancelledRow : ''}`}
                  >
                    <div className={styles.cardBody}>
                      <div className={styles.badgesRow}>
                        <span className={sharedStyles.rowTitle}>{tx.description}</span>
                        <span className={sharedStyles.infoBadge}>
                          {PARTICIPANT_ROLE_LABELS[tx.viewerRole]}
                        </span>
                        {tx.visibilityScope === 'restricted' && (
                          <span className={sharedStyles.warningBadge}>Visão restrita</span>
                        )}
                        {needsReconfirm && (
                          <span className={sharedStyles.warningBadge}>
                            Aguardando reconfirmação
                          </span>
                        )}
                        {isCancelled && <span className={styles.cancelledBadge}>Cancelada</span>}
                      </div>

                      {isCancelled && (
                        <MessageBar intent="warning">
                          <MessageBarBody>
                            Transação compartilhada cancelada pelo proprietário
                            {tx.cancellationReason ? ` — Motivo: "${tx.cancellationReason}"` : '.'}
                          </MessageBarBody>
                        </MessageBar>
                      )}

                      {needsReconfirm && (
                        <MessageBar intent="warning">
                          <MessageBarBody>
                            O valor ou a divisão foi alterado após o aceite. Cota anterior
                            confirmada:{' '}
                            <strong>
                              {formatCentsBrl(
                                tx.myShare.confirmedShareAmountCents ?? tx.myShare.shareAmountCents,
                              )}
                            </strong>{' '}
                            → Nova cota proposta:{' '}
                            <strong>{formatCentsBrl(tx.myShare.shareAmountCents)}</strong>.
                          </MessageBarBody>
                        </MessageBar>
                      )}

                      <span className={sharedStyles.rowMeta}>
                        {formatIsoDateBr(tx.occurredOn)} • Por {tx.sharedBy.name} •{' '}
                        {needsReconfirm ? (
                          <>
                            Sua cota confirmada:{' '}
                            <strong>
                              {formatCentsBrl(
                                tx.myShare.confirmedShareAmountCents ?? tx.myShare.shareAmountCents,
                              )}
                            </strong>{' '}
                            (nova proposta: {formatCentsBrl(tx.myShare.shareAmountCents)})
                          </>
                        ) : (
                          <>
                            Sua cota:{' '}
                            <strong>{formatCentsBrl(tx.myShare.shareAmountCents)}</strong>
                            {(tx.myShare.refundedShareAmountCents ?? 0) > 0 ? (
                              <>
                                {' '}
                                (estorno: -{formatCentsBrl(tx.myShare.refundedShareAmountCents!)} ·
                                líquido:{' '}
                                <strong>
                                  {formatCentsBrl(
                                    tx.myShare.netShareAmountCents ??
                                      Math.max(
                                        0,
                                        tx.myShare.shareAmountCents -
                                          (tx.myShare.refundedShareAmountCents ?? 0),
                                      ),
                                  )}
                                </strong>
                                )
                              </>
                            ) : null}
                          </>
                        )}
                        {tx.visibilityScope === 'full'
                          ? ` • Total: ${formatCentsBrl(tx.totalAmountCents)} (${SPLIT_RULE_LABELS[tx.splitRule]})`
                          : ''}
                      </span>

                      <span className={sharedStyles.rowMeta}>
                        Sua categoria: <strong>{myCatName}</strong>
                        {tx.myShare.privateNotes ? ` • Nota privada: ${tx.myShare.privateNotes}` : ''}
                      </span>

                      {tx.visibilityScope === 'full' && (
                        <div className={styles.participantsList}>
                          {tx.participants.map((p) => (
                            <span key={p.shareId} className={styles.participantChip}>
                              <span>
                                {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]} •{' '}
                                {formatCentsBrl(p.shareAmountCents)}
                                {(p.refundedShareAmountCents ?? 0) > 0
                                  ? ` → líq. ${formatCentsBrl(Math.max(0, p.shareAmountCents - (p.refundedShareAmountCents ?? 0)))}`
                                  : ''}{' '}
                                • {INVITATION_STATUS_LABELS[p.invitationStatus]})
                              </span>
                              {tx.viewerRole === 'owner' && !isCancelled && p.role !== 'owner' && (
                                <Button
                                  appearance="subtle"
                                  size="small"
                                  icon={<PersonDeleteRegular />}
                                  aria-label={`Remover participante ${p.displayName}`}
                                  onClick={() => {
                                    setRemoveError(null);
                                    setRemoveTarget({ transaction: tx, participant: p });
                                  }}
                                />
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className={styles.actionsRow}>
                      {needsReconfirm && (
                        <Button
                          appearance="primary"
                          size="small"
                          icon={<CheckmarkRegular />}
                          disabled={reconfirmingId === tx.id}
                          onClick={() => void handleReconfirm(tx)}
                        >
                          {reconfirmingId === tx.id
                            ? 'Confirmando...'
                            : 'Reconfirmar alteração'}
                        </Button>
                      )}
                      <Button
                        appearance="secondary"
                        size="small"
                        icon={<HistoryRegular />}
                        onClick={() => setAuditTarget(tx)}
                      >
                        Histórico
                      </Button>
                      {!isCancelled && (
                        <Button
                          appearance="secondary"
                          size="small"
                          icon={<TagRegular />}
                          onClick={() => setMyShareTarget(tx)}
                        >
                          Minha categoria / notas
                        </Button>
                      )}
                      {canEditShared && tx.visibilityScope === 'full' && (
                        <Button
                          appearance="secondary"
                          size="small"
                          icon={<EditRegular />}
                          onClick={() => setEditTarget(tx)}
                        >
                          Editar divisão
                        </Button>
                      )}
                      {tx.viewerRole === 'owner' && !isCancelled && (
                        <Button
                          appearance="secondary"
                          size="small"
                          icon={<DeleteRegular />}
                          onClick={() => {
                            setCancelError(null);
                            setCancelReason('');
                            setCancelTarget(tx);
                          }}
                        >
                          Cancelar compartilhada
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </>
      )}

      <MyShareMetadataDialog
        target={myShareTarget}
        activeCategories={activeCategories}
        categoryNameById={categoryNameById}
        csrfToken={csrfToken}
        onClose={() => setMyShareTarget(null)}
        onSaved={(updated) => {
          setSharedTransactions((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item)),
          );
          setFeedback({
            intent: 'success',
            message: 'Sua categoria e notas privadas foram atualizadas.',
          });
        }}
      />

      <EditSharedTransactionDialog
        target={editTarget}
        csrfToken={csrfToken}
        onClose={() => setEditTarget(null)}
        onSaved={(updated) => {
          setSharedTransactions((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item)),
          );
          setFeedback({
            intent: 'success',
            message: 'Campos compartilhados atualizados com sucesso.',
          });
          void loadData();
        }}
      />

      <SharedAuditHistoryDialog target={auditTarget} onClose={() => setAuditTarget(null)} />

      <RecordSettlementDialog
        target={settlementTarget}
        accounts={activeAccounts}
        csrfToken={csrfToken}
        onClose={() => setSettlementTarget(null)}
        onRecorded={() => {
          setFeedback({
            intent: 'success',
            message: 'Acerto de contas registrado com sucesso. Saldos atualizados.',
          });
          void loadData();
        }}
      />

      <LinkSettlementAccountDialog
        target={linkAccountSettlement}
        activeAccounts={activeAccounts}
        allAccounts={accounts}
        csrfToken={csrfToken}
        onClose={() => setLinkAccountSettlement(null)}
        onSaved={() => {
          setFeedback({
            intent: 'success',
            message: 'Conta financeira vinculada ao acerto atualizada com sucesso.',
          });
          void loadData();
        }}
      />

      <Dialog
        open={Boolean(removeTarget)}
        onOpenChange={(_e, data) => {
          if (!data.open && !isRemoving) setRemoveTarget(null);
        }}
      >
        <DialogSurface className={sharedStyles.dialogSurface}>
          <DialogBody>
            <DialogTitle>Remover participante</DialogTitle>
            <DialogContent>
              {removeTarget && (
                <div className={sharedStyles.formGrid}>
                  {removeError && (
                    <MessageBar intent="error">
                      <MessageBarBody>{removeError}</MessageBarBody>
                    </MessageBar>
                  )}
                  <Body1>
                    Deseja remover{' '}
                    <strong>{removeTarget.participant.displayName}</strong> da transação{' '}
                    <strong>&ldquo;{removeTarget.transaction.description}&rdquo;</strong>?
                  </Body1>
                  <Body1 className={styles.emptyState}>
                    O acesso do participante à transação e ao histórico será revogado imediatamente
                    e a divisão restante será recalculada atomicamente (bloqueado se já existir
                    acerto vinculado).
                  </Body1>
                </div>
              )}
            </DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                disabled={isRemoving}
                onClick={() => setRemoveTarget(null)}
              >
                Voltar
              </Button>
              <Button
                appearance="primary"
                disabled={isRemoving}
                onClick={() => void handleConfirmRemoveParticipant()}
              >
                {isRemoving ? 'Removendo...' : 'Confirmar remoção'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(_e, data) => {
          if (!data.open && !isCancelling) setCancelTarget(null);
        }}
      >
        <DialogSurface className={sharedStyles.dialogSurface}>
          <DialogBody>
            <DialogTitle>Cancelar transação compartilhada</DialogTitle>
            <DialogContent>
              {cancelTarget && (
                <div className={sharedStyles.formGrid}>
                  {cancelError && (
                    <MessageBar intent="error">
                      <MessageBarBody>{cancelError}</MessageBarBody>
                    </MessageBar>
                  )}
                  <Body1>
                    O cancelamento lógico notifica todos os participantes, registra o evento no
                    histórico imutável e preserva eventuais acertos de contas já realizados.
                  </Body1>
                  <Field label="Motivo do cancelamento (opcional)">
                    <Input
                      value={cancelReason}
                      maxLength={500}
                      placeholder="Ex.: Compra estornada antes da cobrança"
                      onChange={(_e, data) => setCancelReason(data.value)}
                    />
                  </Field>
                </div>
              )}
            </DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                disabled={isCancelling}
                onClick={() => setCancelTarget(null)}
              >
                Voltar
              </Button>
              <Button
                appearance="primary"
                disabled={isCancelling}
                onClick={() => void handleConfirmCancelTransaction()}
              >
                {isCancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
