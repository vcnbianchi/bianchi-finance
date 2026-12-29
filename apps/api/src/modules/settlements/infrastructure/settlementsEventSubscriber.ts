import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_BALANCE_FLOW_REGISTRY,
  type AccountBalanceFlowRegistry,
} from '../../accounts/index.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import {
  PARTICIPANT_REMOVAL_GUARD_REGISTRY,
  type ParticipantRemovalGuardRegistry,
} from '../../transaction-shares/index.js';
import { AnonymizeUserSettlementsOnAccountDeletionUseCase } from '../application/use-cases/anonymizeUserSettlementsUseCase.js';
import {
  SettlementsAccountFlowAdapter,
  SettlementsParticipantRemovalGuardAdapter,
} from './adapters/settlementsAdapters.js';

@Injectable()
export class SettlementsEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(ACCOUNT_BALANCE_FLOW_REGISTRY)
    private readonly accountFlowRegistry: AccountBalanceFlowRegistry,
    @Inject(PARTICIPANT_REMOVAL_GUARD_REGISTRY)
    private readonly participantRemovalGuardRegistry: ParticipantRemovalGuardRegistry,
    @Inject(SettlementsAccountFlowAdapter)
    private readonly accountFlowAdapter: SettlementsAccountFlowAdapter,
    @Inject(SettlementsParticipantRemovalGuardAdapter)
    private readonly participantRemovalGuardAdapter: SettlementsParticipantRemovalGuardAdapter,
    @Inject(AnonymizeUserSettlementsOnAccountDeletionUseCase)
    private readonly anonymizeUserSettlements: AnonymizeUserSettlementsOnAccountDeletionUseCase,
  ) {}

  public onModuleInit(): void {
    this.accountFlowRegistry.register(this.accountFlowAdapter);
    this.participantRemovalGuardRegistry.register(this.participantRemovalGuardAdapter);

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.anonymizeUserSettlements.execute(event.payload.userId);
      },
      { priority: 15 },
    );
  }
}
