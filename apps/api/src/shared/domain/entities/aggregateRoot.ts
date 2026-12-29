import type { DomainEvent } from '../events/domainEvent.js';

/**
 * Lightweight DDD Aggregate Root base class allowing domain aggregates to record
 * domain events during state transitions and flush them after persistence inside UnitOfWork.
 */
export abstract class AggregateRoot {
  private domainEvents: DomainEvent[] = [];

  protected addDomainEvent(event: DomainEvent): void {
    this.domainEvents.push(event);
  }

  public pullDomainEvents(): DomainEvent[] {
    const events = this.domainEvents;
    this.domainEvents = [];
    return events;
  }
}
