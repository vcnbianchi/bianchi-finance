export interface DomainEvent<TName extends string = string, TPayload = unknown> {
  readonly name: TName;
  readonly occurredAt: Date;
  readonly payload: TPayload;
}

export type DomainEventHandler<TEvent extends DomainEvent = DomainEvent> = (
  event: TEvent,
) => Promise<void>;

export interface DomainEventSubscriptionOptions {
  /** Lower numbers run first. Default is 50. */
  priority?: number;
}

export interface DomainEventBus {
  publish<TEvent extends DomainEvent>(event: TEvent): Promise<void>;
  subscribe<TEvent extends DomainEvent>(
    eventName: TEvent['name'],
    handler: DomainEventHandler<TEvent>,
    options?: DomainEventSubscriptionOptions,
  ): () => void;
}
