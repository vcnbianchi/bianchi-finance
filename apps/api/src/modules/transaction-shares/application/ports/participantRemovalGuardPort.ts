/**
 * Outgoing guard port allowing higher-level domains (such as Settlements for DP-02)
 * to block removal of a participant from a shared transaction without creating a cycle.
 */
export interface ParticipantRemovalGuardProvider {
  hasLinkedSettlement(transactionId: string, participantUserId: string | null): Promise<boolean>;
}

export class ParticipantRemovalGuardRegistry {
  private readonly providers: ParticipantRemovalGuardProvider[] = [];

  public register(provider: ParticipantRemovalGuardProvider): void {
    this.providers.push(provider);
  }

  public async hasLinkedSettlement(
    transactionId: string,
    participantUserId: string | null,
  ): Promise<boolean> {
    for (const provider of this.providers) {
      if (await provider.hasLinkedSettlement(transactionId, participantUserId)) {
        return true;
      }
    }
    return false;
  }
}
