import { getTodayIsoBrt } from '@bianchi-finance/shared';
import type { Clock } from '../../application/ports/clock.js';

export class SystemClock implements Clock {
  public now(): Date {
    return new Date();
  }

  public todayIsoBrt(): string {
    return getTodayIsoBrt();
  }
}
