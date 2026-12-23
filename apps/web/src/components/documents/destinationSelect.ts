export type DestinationChoice =
  | { kind: 'none' }
  | { kind: 'account'; id: string }
  | { kind: 'card'; id: string };

export function destinationFromIds(
  financialAccountId: string | null,
  creditCardId: string | null,
): DestinationChoice {
  if (financialAccountId) return { kind: 'account', id: financialAccountId };
  if (creditCardId) return { kind: 'card', id: creditCardId };
  return { kind: 'none' };
}

export function serializeDestinationChoice(choice: DestinationChoice): string {
  if (choice.kind === 'none') return 'none';
  return `${choice.kind}:${choice.id}`;
}

export function parseDestinationChoice(raw: string | undefined): DestinationChoice {
  if (!raw || raw === 'none') return { kind: 'none' };
  const separator = raw.indexOf(':');
  if (separator <= 0) return { kind: 'none' };
  const kind = raw.slice(0, separator);
  const id = raw.slice(separator + 1);
  if (!id) return { kind: 'none' };
  if (kind === 'account') return { kind: 'account', id };
  if (kind === 'card') return { kind: 'card', id };
  return { kind: 'none' };
}

export function destinationToIds(choice: DestinationChoice): {
  financialAccountId: string | null;
  creditCardId: string | null;
} {
  if (choice.kind === 'account') {
    return { financialAccountId: choice.id, creditCardId: null };
  }
  if (choice.kind === 'card') {
    return { financialAccountId: null, creditCardId: choice.id };
  }
  return { financialAccountId: null, creditCardId: null };
}
