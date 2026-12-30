import { getTodayIsoDate } from '@bianchi-finance/shared';
import type { Clock } from '../../application/ports/clock.js';

export class SystemClock implements Clock {
  public now(): Date {
    return new Date();
  }

  public todayIsoDate(timeZone: string): string {
    return getTodayIsoDate(timeZone, this.now());
  }
}
