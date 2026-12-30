import {
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULE_LABELS,
  VISIBILITY_SCOPE_LABELS,
  formatIsoDateBr,
  formatMoneyCents,
  type ShareInvitationDto,
} from '@bianchi-finance/shared';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { CheckmarkRegular, DismissRegular } from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { EmptyState, SectionCard, StatusBadge } from '../../../shared/ui/index.js';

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
});

export interface ShareInvitationsSectionProps {
  invitations: ShareInvitationDto[];
  respondingId: string | null;
  onRespond: (invitation: ShareInvitationDto, decision: 'accept' | 'decline') => void;
}

export function ShareInvitationsSection({ invitations, respondingId, onRespond }: ShareInvitationsSectionProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();

  return (
    <SectionCard title={`Convites pendentes (${invitations.length})`} ariaLabel="Convites pendentes">
      {invitations.length === 0 ? (
        <EmptyState message="Nenhum convite pendente no momento. Transações compartilhadas por outras pessoas aparecem aqui antes de impactarem sua visão financeira." />
      ) : (
        invitations.map((inv) => (
          <div key={inv.shareId} className={pageStyles.rowItem}>
            <div className={styles.cardBody}>
              <div className={styles.badgesRow}>
                <span className={pageStyles.rowTitle}>{inv.description}</span>
                <StatusBadge tone="brand">{PARTICIPANT_ROLE_LABELS[inv.role]}</StatusBadge>
                <StatusBadge tone="warning">{VISIBILITY_SCOPE_LABELS[inv.visibilityScope]}</StatusBadge>
              </div>
              <span className={pageStyles.rowMeta}>
                Compartilhado por {inv.sharedBy.name} • Data: {formatIsoDateBr(inv.occurredOn)} • Sua cota:{' '}
                <strong>{formatMoneyCents(inv.myShareAmountCents, inv.currencyCode)}</strong>
                {inv.visibilityScope === 'full'
                  ? ` • Total: ${formatMoneyCents(inv.totalAmountCents, inv.currencyCode)} (${SPLIT_RULE_LABELS[inv.splitRule]})`
                  : ''}
              </span>

              {inv.visibilityScope === 'full' && inv.participants.length > 0 ? (
                <div className={styles.participantsList}>
                  {inv.participants.map((p) => (
                    <span key={p.shareId} className={styles.participantChip}>
                      {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]} •{' '}
                      {formatMoneyCents(p.shareAmountCents, inv.currencyCode)})
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div className={styles.actionsRow}>
              <Button
                appearance="primary"
                size="small"
                icon={<CheckmarkRegular />}
                disabled={respondingId === inv.shareId}
                onClick={() => onRespond(inv, 'accept')}
              >
                Aceitar
              </Button>
              <Button
                appearance="secondary"
                size="small"
                icon={<DismissRegular />}
                disabled={respondingId === inv.shareId}
                onClick={() => onRespond(inv, 'decline')}
              >
                Recusar
              </Button>
            </div>
          </div>
        ))
      )}
    </SectionCard>
  );
}
