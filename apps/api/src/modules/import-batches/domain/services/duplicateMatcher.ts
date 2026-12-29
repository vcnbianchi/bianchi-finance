import type { DuplicateCandidateTransactionDto } from '@bianchi-finance/shared';
import type { ExtractedCandidateItem } from './extractorValidation.js';

export const DUPLICATE_DATE_WINDOW_DAYS = 3;

export interface DestinationRef {
  financialAccountId: string | null;
  creditCardId: string | null;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day! + deltaDays));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysIso(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const msA = Date.UTC(ay!, am! - 1, ad!);
  const msB = Date.UTC(by!, bm! - 1, bd!);
  return Math.round((msA - msB) / 86_400_000);
}

function normalizeDescriptionForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeDescription(normalized: string): string[] {
  return normalized.split(' ').filter((token) => token.length >= 3);
}

export function isDescriptionSimilar(a: string, b: string): boolean {
  const normA = normalizeDescriptionForMatch(a);
  const normB = normalizeDescriptionForMatch(b);
  if (!normA || !normB) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) {
    return true;
  }

  const tokensA = new Set(tokenizeDescription(normA));
  const tokensB = new Set(tokenizeDescription(normB));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return false;
  }

  let shared = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      shared += 1;
    }
  }

  const minSize = Math.min(tokensA.size, tokensB.size);
  return shared > 0 && shared / minSize >= 0.5;
}

export function findBestDuplicateCandidate(
  item: ExtractedCandidateItem,
  candidates: readonly DuplicateCandidateTransactionDto[],
  destination: DestinationRef,
): DuplicateCandidateTransactionDto | null {
  let best: DuplicateCandidateTransactionDto | null = null;
  let bestScore = -1;

  for (const candidate of candidates) {
    if (candidate.type !== item.type) continue;
    if (candidate.amountCents !== item.amountCents) continue;

    const dayDiff = Math.abs(diffDaysIso(candidate.occurredOn, item.occurredOn));
    if (dayDiff > DUPLICATE_DATE_WINDOW_DAYS) continue;

    const sameAccount =
      destination.financialAccountId !== null &&
      candidate.financialAccountId === destination.financialAccountId;
    const sameCard =
      destination.creditCardId !== null && candidate.creditCardId === destination.creditCardId;
    const similarDesc = isDescriptionSimilar(item.description, candidate.description);

    if (!sameAccount && !sameCard && !similarDesc) {
      continue;
    }

    const score =
      (similarDesc ? 10 : 0) +
      (sameAccount || sameCard ? 5 : 0) +
      (DUPLICATE_DATE_WINDOW_DAYS - dayDiff);

    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

export function resolveEffectiveDestination(
  item: DestinationRef,
  batchDefaults: DestinationRef,
): DestinationRef {
  if (item.financialAccountId !== null || item.creditCardId !== null) {
    return item;
  }
  return batchDefaults;
}
