import {
  INVITATION_STATUS_LABELS,
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULE_LABELS,
  VISIBILITY_SCOPE_LABELS,
  formatCentsBrl,
  formatIsoDateBr,
  type CategoryDto,
  type ShareInvitationDto,
  type SharedTransactionViewDto,
} from '@bianchi-finance/shared';
import {
  Body1,
  Button,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
} from '@fluentui/react-components';
import {
  CheckmarkRegular,
  DismissRegular,
  EditRegular,
  TagRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EditSharedTransactionDialog,
  type EditableSharedTransaction,
} from '../components/sharing/EditSharedTransactionDialog.js';
import { MyShareMetadataDialog } from '../components/sharing/MyShareMetadataDialog.js';
import { AuthApiError } from '../services/authClient.js';
import { listCategories } from '../services/ledgerClient.js';
import {
  acceptShareInvitation,
  declineShareInvitation,
  listShareInvitations,
  listSharedTransactions,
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
});

interface SharedTransactionsPageProps {
  csrfToken: string | null;
}

export function SharedTransactionsPage({ csrfToken }: SharedTransactionsPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [invitations, setInvitations] = useState<ShareInvitationDto[]>([]);
  const [sharedTransactions, setSharedTransactions] = useState<SharedTransactionViewDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    intent: 'success' | 'error';
    message: string;
  } | null>(null);

  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [myShareTarget, setMyShareTarget] = useState<SharedTransactionViewDto | null>(null);
  const [editTarget, setEditTarget] = useState<EditableSharedTransaction | null>(null);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [invList, txList, catList] = await Promise.all([
        listShareInvitations(signal),
        listSharedTransactions(signal),
        listCategories(signal),
      ]);
      if (signal?.aborted) return;
      setInvitations(invList);
      setSharedTransactions(txList);
      setCategories(catList);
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
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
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
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível responder ao convite.',
      });
    } finally {
      setRespondingId(null);
    }
  };

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Compartilhadas</h1>
          <span className={sharedStyles.pageSubtitle}>
            Gerencie convites pendentes e acompanhe suas cotas em transações compartilhadas com
            privacidade garantida no servidor.
          </span>
        </div>
      </div>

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
                const canEditShared = tx.viewerRole === 'owner' || tx.viewerRole === 'editor';
                const myCatName = tx.myShare.categoryId
                  ? (categoryNameById.get(tx.myShare.categoryId) ?? 'Categoria')
                  : 'Sem categoria';

                return (
                  <div key={tx.id} className={sharedStyles.rowItem}>
                    <div className={styles.cardBody}>
                      <div className={styles.badgesRow}>
                        <span className={sharedStyles.rowTitle}>{tx.description}</span>
                        <span className={sharedStyles.infoBadge}>
                          {PARTICIPANT_ROLE_LABELS[tx.viewerRole]}
                        </span>
                        {tx.visibilityScope === 'restricted' && (
                          <span className={sharedStyles.warningBadge}>Visão restrita</span>
                        )}
                      </div>

                      <span className={sharedStyles.rowMeta}>
                        {formatIsoDateBr(tx.occurredOn)} • Por {tx.sharedBy.name} • Sua cota:{' '}
                        <strong>{formatCentsBrl(tx.myShare.shareAmountCents)}</strong>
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
                              {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]} •{' '}
                              {formatCentsBrl(p.shareAmountCents)} •{' '}
                              {INVITATION_STATUS_LABELS[p.invitationStatus]})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className={styles.actionsRow}>
                      <Button
                        appearance="secondary"
                        size="small"
                        icon={<TagRegular />}
                        onClick={() => setMyShareTarget(tx)}
                      >
                        Minha categoria / notas
                      </Button>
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
        }}
      />
    </>
  );
}
