import {
  INVITATION_STATUS_LABELS,
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULE_LABELS,
  formatIsoDateBr,
  formatMoneyCents,
  type SharedParticipantSummaryDto,
  type SharedTransactionOwnerViewDto,
  type SharedTransactionViewDto,
} from '@bianchi-finance/shared';
import { Button, MessageBar, MessageBarBody, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import {
  CheckmarkRegular,
  DeleteRegular,
  EditRegular,
  HistoryRegular,
  PersonDeleteRegular,
  TagRegular,
} from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { EmptyState, SectionCard, StatusBadge } from '../../../shared/ui/index.js';
import type { EditableSharedTransaction } from './EditSharedTransactionDialog.js';

const useStyles = makeStyles({
  badgesRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  cardBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    minWidth: 0,
    flex: 1,
  },
  participantsList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalXS,
    marginTop: tokens.spacingVerticalXXS,
  },
  participantChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusSmall,
    padding: '3px 8px',
  },
  actionsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
    flexWrap: 'wrap',
  },
  cancelledRow: {
    opacity: 0.78,
  },
});

export interface SharedTransactionsListSectionProps {
  transactions: SharedTransactionViewDto[];
  categoryNameById: Map<string, string>;
  reconfirmingId: string | null;
  onReconfirm: (tx: SharedTransactionViewDto) => void;
  onOpenAudit: (tx: SharedTransactionViewDto) => void;
  onOpenMyShare: (tx: SharedTransactionViewDto) => void;
  onOpenEdit: (tx: EditableSharedTransaction) => void;
  onOpenRemoveParticipant: (
    transaction: SharedTransactionOwnerViewDto,
    participant: SharedParticipantSummaryDto,
  ) => void;
  onOpenCancel: (transaction: SharedTransactionOwnerViewDto) => void;
}

export function SharedTransactionsListSection({
  transactions,
  categoryNameById,
  reconfirmingId,
  onReconfirm,
  onOpenAudit,
  onOpenMyShare,
  onOpenEdit,
  onOpenRemoveParticipant,
  onOpenCancel,
}: SharedTransactionsListSectionProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();

  return (
    <SectionCard title={`Transações compartilhadas (${transactions.length})`} ariaLabel="Transações compartilhadas">
      {transactions.length === 0 ? (
        <EmptyState message="Nenhuma transação compartilhada ativa. Você pode compartilhar qualquer receita ou despesa na tela de Transações." />
      ) : (
        transactions.map((tx) => {
          const isCancelled = tx.cancelledAt !== null;
          const needsReconfirm = !isCancelled && tx.myShare.invitationStatus === 'pending_reconfirmation';
          const canEditShared =
            !isCancelled && !needsReconfirm && (tx.viewerRole === 'owner' || tx.viewerRole === 'editor');
          const myCatName = tx.myShare.categoryId
            ? (categoryNameById.get(tx.myShare.categoryId) ?? 'Categoria')
            : 'Sem categoria';

          return (
            <div key={tx.id} className={mergeClasses(pageStyles.rowItem, isCancelled && styles.cancelledRow)}>
              <div className={styles.cardBody}>
                <div className={styles.badgesRow}>
                  <span className={pageStyles.rowTitle}>{tx.description}</span>
                  <StatusBadge tone="brand">{PARTICIPANT_ROLE_LABELS[tx.viewerRole]}</StatusBadge>
                  {tx.visibilityScope === 'restricted' ? (
                    <StatusBadge tone="warning">Visão restrita</StatusBadge>
                  ) : null}
                  {needsReconfirm ? <StatusBadge tone="warning">Aguardando reconfirmação</StatusBadge> : null}
                  {isCancelled ? <StatusBadge tone="danger">Cancelada</StatusBadge> : null}
                </div>

                {isCancelled ? (
                  <MessageBar intent="warning">
                    <MessageBarBody>
                      Transação compartilhada cancelada pelo proprietário
                      {tx.cancellationReason ? ` — Motivo: "${tx.cancellationReason}"` : '.'}
                    </MessageBarBody>
                  </MessageBar>
                ) : null}

                {needsReconfirm ? (
                  <MessageBar intent="warning">
                    <MessageBarBody>
                      O valor ou a divisão foi alterado após o aceite. Cota anterior confirmada:{' '}
                      <strong>
                        {formatMoneyCents(
                          tx.myShare.confirmedShareAmountCents ?? tx.myShare.shareAmountCents,
                          tx.currencyCode,
                        )}
                      </strong>{' '}
                      → Nova cota proposta:{' '}
                      <strong>{formatMoneyCents(tx.myShare.shareAmountCents, tx.currencyCode)}</strong>.
                    </MessageBarBody>
                  </MessageBar>
                ) : null}

                <span className={pageStyles.rowMeta}>
                  {formatIsoDateBr(tx.occurredOn)} • Por {tx.sharedBy.name} •{' '}
                  {needsReconfirm ? (
                    <>
                      Sua cota confirmada:{' '}
                      <strong>
                        {formatMoneyCents(
                          tx.myShare.confirmedShareAmountCents ?? tx.myShare.shareAmountCents,
                          tx.currencyCode,
                        )}
                      </strong>{' '}
                      (nova proposta: {formatMoneyCents(tx.myShare.shareAmountCents, tx.currencyCode)})
                    </>
                  ) : (
                    <>
                      Sua cota: <strong>{formatMoneyCents(tx.myShare.shareAmountCents, tx.currencyCode)}</strong>
                      {(tx.myShare.refundedShareAmountCents ?? 0) > 0 ? (
                        <>
                          {' '}
                          (estorno: -{formatMoneyCents(tx.myShare.refundedShareAmountCents!, tx.currencyCode)} ·
                          líquido:{' '}
                          <strong>
                            {formatMoneyCents(
                              tx.myShare.netShareAmountCents ??
                                Math.max(0, tx.myShare.shareAmountCents - (tx.myShare.refundedShareAmountCents ?? 0)),
                              tx.currencyCode,
                            )}
                          </strong>
                          )
                        </>
                      ) : null}
                    </>
                  )}
                  {tx.visibilityScope === 'full'
                    ? ` • Total: ${formatMoneyCents(tx.totalAmountCents, tx.currencyCode)} (${SPLIT_RULE_LABELS[tx.splitRule]})`
                    : ''}
                </span>

                <span className={pageStyles.rowMeta}>
                  Sua categoria: <strong>{myCatName}</strong>
                  {tx.myShare.privateNotes ? ` • Nota privada: ${tx.myShare.privateNotes}` : ''}
                </span>

                {tx.visibilityScope === 'full' ? (
                  <div className={styles.participantsList}>
                    {tx.participants.map((p) => (
                      <span key={p.shareId} className={styles.participantChip}>
                        <span>
                          {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]} •{' '}
                          {formatMoneyCents(p.shareAmountCents, tx.currencyCode)}
                          {(p.refundedShareAmountCents ?? 0) > 0
                            ? ` → líq. ${formatMoneyCents(Math.max(0, p.shareAmountCents - (p.refundedShareAmountCents ?? 0)), tx.currencyCode)}`
                            : ''}{' '}
                          • {INVITATION_STATUS_LABELS[p.invitationStatus]})
                        </span>
                        {tx.viewerRole === 'owner' && !isCancelled && p.role !== 'owner' ? (
                          <Button
                            appearance="subtle"
                            size="small"
                            icon={<PersonDeleteRegular />}
                            aria-label={`Remover participante ${p.displayName}`}
                            onClick={() => onOpenRemoveParticipant(tx, p)}
                          />
                        ) : null}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className={styles.actionsRow}>
                {needsReconfirm ? (
                  <Button
                    appearance="primary"
                    size="small"
                    icon={<CheckmarkRegular />}
                    disabled={reconfirmingId === tx.id}
                    onClick={() => onReconfirm(tx)}
                  >
                    {reconfirmingId === tx.id ? 'Confirmando...' : 'Reconfirmar alteração'}
                  </Button>
                ) : null}
                <Button appearance="secondary" size="small" icon={<HistoryRegular />} onClick={() => onOpenAudit(tx)}>
                  Histórico
                </Button>
                {!isCancelled ? (
                  <Button appearance="secondary" size="small" icon={<TagRegular />} onClick={() => onOpenMyShare(tx)}>
                    Minha categoria / notas
                  </Button>
                ) : null}
                {canEditShared && tx.visibilityScope === 'full' ? (
                  <Button appearance="secondary" size="small" icon={<EditRegular />} onClick={() => onOpenEdit(tx)}>
                    Editar divisão
                  </Button>
                ) : null}
                {tx.viewerRole === 'owner' && !isCancelled ? (
                  <Button appearance="secondary" size="small" icon={<DeleteRegular />} onClick={() => onOpenCancel(tx)}>
                    Cancelar compartilhada
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })
      )}
    </SectionCard>
  );
}
