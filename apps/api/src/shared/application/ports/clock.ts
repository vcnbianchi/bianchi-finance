export interface Clock {
  now(): Date;
  todayIsoDate(timeZone: string): string;
}
