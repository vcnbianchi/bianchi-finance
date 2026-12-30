import {
  AUDIT_ACTION_LABELS,
  DEFAULT_TIMEZONE,
  INVITATION_STATUS_LABELS,
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULE_LABELS,
  formatIsoDateBr,
  formatMoneyCents,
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
  MessageBar,
  MessageBarBody,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { formatDateTime } from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { LoadingState } from '../../../shared/ui/index.js';
import { useOptionalAuthUser } from '../../auth/index.js';
import { useSharedAuditEntriesQuery } from '../hooks/useSharing.js';

const useStyles = makeStyles({
  timeline: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    marginTop: tokens.spacingVerticalS,
  },
  entryCard: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    backgroundColor: tokens.colorNeutralBackground2,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
  },
  entryHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  entryTitle: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground1,
  },
  entryMeta: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  diffList: {
    margin: `${tokens.spacingVerticalXXS} 0 0 ${tokens.spacingHorizontalL}`,
    padding: 0,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
  },
});

function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return '—';
  if (status === 'removed') return 'Removido';
  return INVITATION_STATUS_LABELS[status as keyof typeof INVITATION_STATUS_LABELS] ?? status;
}

export interface SharedAuditHistoryDialogProps {
  target: SharedTransactionViewDto | null;
  onClose: () => void;
}

export function SharedAuditHistoryDialog({ target, onClose }: SharedAuditHistoryDialogProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const user = useOptionalAuthUser();
  const userTimeZone = user?.timezone ?? DEFAULT_TIMEZONE;

  const auditQuery = useSharedAuditEntriesQuery(target?.id ?? null);
  const entries = auditQuery.data ?? [];

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurfaceWide}>
        <DialogBody>
          <DialogTitle>Histórico de alterações</DialogTitle>
          <DialogContent>
            {target ? (
              <>
                <Body1>
                  Transação: <strong>{target.description}</strong>
                </Body1>

                {auditQuery.isPending ? (
                  <LoadingState label="Carregando histórico..." />
                ) : auditQuery.isError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>
                      {resolveApiErrorMessage(auditQuery.error, 'Não foi possível carregar o histórico de alterações.')}
                    </MessageBarBody>
                  </MessageBar>
                ) : entries.length === 0 ? (
                  <Body1 className={styles.entryMeta}>
                    Nenhuma alteração visível registrada para sua permissão até o momento.
                  </Body1>
                ) : (
                  <div className={styles.timeline}>
                    {entries.map((entry) => {
                      const { changes } = entry;
                      return (
                        <div key={entry.id} className={styles.entryCard}>
                          <div className={styles.entryHeader}>
                            <span className={styles.entryTitle}>{AUDIT_ACTION_LABELS[entry.action]}</span>
                            <span className={styles.entryMeta}>
                              {entry.actorDisplayName} • {formatDateTime(entry.createdAt, userTimeZone)}
                            </span>
                          </div>

                          <ul className={styles.diffList}>
                            {changes.description ? (
                              <li>
                                Descrição: &ldquo;{changes.description.before}&rdquo; → &ldquo;
                                {changes.description.after}&rdquo;
                              </li>
                            ) : null}
                            {changes.occurredOn ? (
                              <li>
                                Data: {formatIsoDateBr(changes.occurredOn.before)} →{' '}
                                <strong>{formatIsoDateBr(changes.occurredOn.after)}</strong>
                              </li>
                            ) : null}
                            {changes.totalAmountCents ? (
                              <li>
                                Valor total: {formatMoneyCents(changes.totalAmountCents.before, target.currencyCode)} →{' '}
                                <strong>{formatMoneyCents(changes.totalAmountCents.after, target.currencyCode)}</strong>
                              </li>
                            ) : null}
                            {changes.splitRule ? (
                              <li>
                                Regra de divisão: {SPLIT_RULE_LABELS[changes.splitRule.before]} →{' '}
                                <strong>{SPLIT_RULE_LABELS[changes.splitRule.after]}</strong>
                              </li>
                            ) : null}
                            {changes.removedParticipant ? (
                              <li>
                                Participante removido: <strong>{changes.removedParticipant.displayName}</strong> (cota
                                anterior:{' '}
                                {formatMoneyCents(
                                  changes.removedParticipant.shareAmountCentsBefore,
                                  target.currencyCode,
                                )}
                                )
                              </li>
                            ) : null}
                            {changes.shares?.map((s) => (
                              <li key={`${entry.id}-${s.shareId}`}>
                                {s.displayName} ({PARTICIPANT_ROLE_LABELS[s.role]}):{' '}
                                {s.shareAmountCentsBefore !== null
                                  ? formatMoneyCents(s.shareAmountCentsBefore, target.currencyCode)
                                  : '—'}{' '}
                                →{' '}
                                <strong>
                                  {s.shareAmountCentsAfter !== null
                                    ? formatMoneyCents(s.shareAmountCentsAfter, target.currencyCode)
                                    : 'Removido'}
                                </strong>
                                {s.statusBefore !== undefined &&
                                s.statusAfter !== undefined &&
                                s.statusBefore !== s.statusAfter
                                  ? ` (${formatStatusLabel(s.statusBefore)} → ${formatStatusLabel(s.statusAfter)})`
                                  : ''}
                              </li>
                            ))}
                            {changes.cancelled ? (
                              <li>
                                Transação cancelada pelo proprietário
                                {changes.cancelled.reason ? ` — Motivo: "${changes.cancelled.reason}"` : '.'}
                              </li>
                            ) : null}
                            {changes.ownerPrivate ? (
                              <li>Metadados privados do proprietário atualizados (visíveis apenas para você).</li>
                            ) : null}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : null}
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
