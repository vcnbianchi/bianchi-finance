import {
  AUDIT_ACTION_LABELS,
  INVITATION_STATUS_LABELS,
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULE_LABELS,
  formatCentsBrl,
  formatIsoDateBr,
  type SharedAuditEntryDto,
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
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import { useEffect, useState } from 'react';
import { AuthApiError } from '../../services/authClient.js';
import { listSharedTransactionAuditEntries } from '../../services/sharingClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

const useStyles = makeStyles({
  wideDialog: {
    maxWidth: '680px',
  },
  timeline: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    marginTop: '8px',
  },
  entryCard: {
    border: '1px solid #E0E0E0',
    borderRadius: '6px',
    padding: '10px 12px',
    backgroundColor: '#FAFAFA',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  entryHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  entryTitle: {
    fontWeight: 600,
    fontSize: '13px',
    color: '#242424',
  },
  entryMeta: {
    fontSize: '12px',
    color: '#616161',
  },
  diffList: {
    margin: '4px 0 0 16px',
    padding: 0,
    fontSize: '12px',
    color: '#323130',
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
  },
});

const BRT_DATETIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return '—';
  if (status === 'removed') return 'Removido';
  return INVITATION_STATUS_LABELS[status as keyof typeof INVITATION_STATUS_LABELS] ?? status;
}

interface SharedAuditHistoryDialogProps {
  target: SharedTransactionViewDto | null;
  onClose: () => void;
}

export function SharedAuditHistoryDialog({ target, onClose }: SharedAuditHistoryDialogProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [entries, setEntries] = useState<SharedAuditEntryDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setEntries([]);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    listSharedTransactionAuditEntries(target.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setEntries(data);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível carregar o histórico de alterações.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [target]);

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_e, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.wideDialog)}>
        <DialogBody>
          <DialogTitle>Histórico de alterações</DialogTitle>
          <DialogContent>
            {target && (
              <>
                <Body1>
                  Transação: <strong>{target.description}</strong>
                </Body1>

                {isLoading ? (
                  <Spinner label="Carregando histórico..." />
                ) : error ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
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
                            <span className={styles.entryTitle}>
                              {AUDIT_ACTION_LABELS[entry.action]}
                            </span>
                            <span className={styles.entryMeta}>
                              {entry.actorDisplayName} •{' '}
                              {BRT_DATETIME_FORMATTER.format(new Date(entry.createdAt))}
                            </span>
                          </div>

                          <ul className={styles.diffList}>
                            {changes.description && (
                              <li>
                                Descrição: &ldquo;{changes.description.before}&rdquo; → &ldquo;
                                {changes.description.after}&rdquo;
                              </li>
                            )}
                            {changes.occurredOn && (
                              <li>
                                Data: {formatIsoDateBr(changes.occurredOn.before)} →{' '}
                                <strong>{formatIsoDateBr(changes.occurredOn.after)}</strong>
                              </li>
                            )}
                            {changes.totalAmountCents && (
                              <li>
                                Valor total: {formatCentsBrl(changes.totalAmountCents.before)} →{' '}
                                <strong>{formatCentsBrl(changes.totalAmountCents.after)}</strong>
                              </li>
                            )}
                            {changes.splitRule && (
                              <li>
                                Regra de divisão: {SPLIT_RULE_LABELS[changes.splitRule.before]} →{' '}
                                <strong>{SPLIT_RULE_LABELS[changes.splitRule.after]}</strong>
                              </li>
                            )}
                            {changes.removedParticipant && (
                              <li>
                                Participante removido:{' '}
                                <strong>{changes.removedParticipant.displayName}</strong> (cota
                                anterior:{' '}
                                {formatCentsBrl(changes.removedParticipant.shareAmountCentsBefore)})
                              </li>
                            )}
                            {changes.shares?.map((s) => (
                              <li key={`${entry.id}-${s.shareId}`}>
                                {s.displayName} ({PARTICIPANT_ROLE_LABELS[s.role]}):{' '}
                                {s.shareAmountCentsBefore !== null
                                  ? formatCentsBrl(s.shareAmountCentsBefore)
                                  : '—'}{' '}
                                →{' '}
                                <strong>
                                  {s.shareAmountCentsAfter !== null
                                    ? formatCentsBrl(s.shareAmountCentsAfter)
                                    : 'Removido'}
                                </strong>
                                {s.statusBefore !== undefined &&
                                s.statusAfter !== undefined &&
                                s.statusBefore !== s.statusAfter
                                  ? ` (${formatStatusLabel(s.statusBefore)} → ${formatStatusLabel(s.statusAfter)})`
                                  : ''}
                              </li>
                            ))}
                            {changes.cancelled && (
                              <li>
                                Transação cancelada pelo proprietário
                                {changes.cancelled.reason
                                  ? ` — Motivo: "${changes.cancelled.reason}"`
                                  : '.'}
                              </li>
                            )}
                            {changes.ownerPrivate && (
                              <li>
                                Metadados privados do proprietário atualizados (visíveis apenas para
                                você).
                              </li>
                            )}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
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
