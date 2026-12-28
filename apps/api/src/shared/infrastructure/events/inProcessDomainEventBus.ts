import type {
  DomainEvent,
  DomainEventBus,
  DomainEventHandler,
  DomainEventSubscriptionOptions,
} from '../../domain/events/domainEvent.js';

interface RegisteredHandler {
  handler: DomainEventHandler;
  priority: number;
  order: number;
}

export class InProcessDomainEventBus implements DomainEventBus {
  private readonly handlers = new Map<string, RegisteredHandler[]>();
  private nextOrder = 0;

  public subscribe<TEvent extends DomainEvent>(
    eventName: TEvent['name'],
    handler: DomainEventHandler<TEvent>,
    options?: DomainEventSubscriptionOptions,
  ): () => void {
    let eventHandlers = this.handlers.get(eventName);
    if (!eventHandlers) {
      eventHandlers = [];
      this.handlers.set(eventName, eventHandlers);
    }

    const entry: RegisteredHandler = {
      handler: handler as DomainEventHandler,
      priority: options?.priority ?? 50,
      order: this.nextOrder++,
    };
    eventHandlers.push(entry);
    eventHandlers.sort((a, b) => a.priority - b.priority || a.order - b.order);

    return () => {
      const list = this.handlers.get(eventName);
      if (!list) return;
      const idx = list.indexOf(entry);
      if (idx !== -1) {
        list.splice(idx, 1);
      }
      if (list.length === 0) {
        this.handlers.delete(eventName);
      }
    };
  }

  public async publish<TEvent extends DomainEvent>(event: TEvent): Promise<void> {
    const eventHandlers = this.handlers.get(event.name);
    if (!eventHandlers || eventHandlers.length === 0) {
      return;
    }

    for (const entry of [...eventHandlers]) {
      await entry.handler(event);
    }
  }
}
