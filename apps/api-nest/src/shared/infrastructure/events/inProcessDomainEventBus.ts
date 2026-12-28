import type {
  DomainEvent,
  DomainEventBus,
  DomainEventHandler,
} from '../../domain/events/domainEvent.js';

export class InProcessDomainEventBus implements DomainEventBus {
  private readonly handlers = new Map<string, Set<DomainEventHandler>>();

  public subscribe<TEvent extends DomainEvent>(
    eventName: TEvent['name'],
    handler: DomainEventHandler<TEvent>,
  ): () => void {
    let eventHandlers = this.handlers.get(eventName);
    if (!eventHandlers) {
      eventHandlers = new Set();
      this.handlers.set(eventName, eventHandlers);
    }

    const typedHandler = handler as DomainEventHandler;
    eventHandlers.add(typedHandler);

    return () => {
      eventHandlers.delete(typedHandler);
      if (eventHandlers.size === 0) {
        this.handlers.delete(eventName);
      }
    };
  }

  public async publish<TEvent extends DomainEvent>(event: TEvent): Promise<void> {
    const eventHandlers = this.handlers.get(event.name);
    if (!eventHandlers || eventHandlers.size === 0) {
      return;
    }

    for (const handler of [...eventHandlers]) {
      await handler(event);
    }
  }
}
