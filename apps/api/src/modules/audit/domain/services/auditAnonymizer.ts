import { ANONYMIZED_USER_LABEL } from '@bianchi-finance/shared';
import type { StoredAuditChanges } from '../entities/auditEntry.js';

export function anonymizeAuditChanges(
  changes: StoredAuditChanges,
  targetUserId: string,
  targetNameLower: string,
  targetEmailNormalized: string,
  stripOwnerPrivate: boolean,
): { changed: boolean; next: StoredAuditChanges } {
  let changed = false;
  const next: StoredAuditChanges = { ...changes };

  if (stripOwnerPrivate && next.ownerPrivate !== undefined) {
    delete next.ownerPrivate;
    changed = true;
  }

  if (next.shares && next.shares.length > 0) {
    next.shares = next.shares.map((s) => {
      const displayLower = s.displayName.toLowerCase();
      const isTarget =
        s.participantUserId === targetUserId ||
        s.invitedEmail === targetEmailNormalized ||
        displayLower === targetEmailNormalized ||
        (s.participantUserId === null && displayLower === targetNameLower);
      if (!isTarget) return s;
      changed = true;
      const scrubbed = { ...s };
      scrubbed.participantUserId = null;
      scrubbed.displayName = ANONYMIZED_USER_LABEL;
      delete scrubbed.invitedEmail;
      return scrubbed;
    });
  }

  if (next.removedParticipant) {
    const rp = next.removedParticipant;
    const rpLower = rp.displayName.toLowerCase();
    if (
      rp.participantUserId === targetUserId ||
      rpLower === targetEmailNormalized ||
      (rp.participantUserId === null && rpLower === targetNameLower)
    ) {
      changed = true;
      next.removedParticipant = {
        ...rp,
        participantUserId: null,
        displayName: ANONYMIZED_USER_LABEL,
      };
    }
  }

  return { changed, next };
}
