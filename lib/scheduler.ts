/**
 * What the app needs from a calendar system, at the level of the two calendars:
 *   "setter" = the round robin (Alain + Luis), "alinka" = Alinka's own calendar.
 * Implemented by the sandbox (in memory) and by Calendly (lib/calendly.ts).
 */
export type Pool = "alinka" | "setter";
export type Invitee = { firstName: string; lastName: string; email: string; timezone: string; phone?: string };
export type BookMeta = { title: string; notes: string; score: number };
export type Booked = { host: string; hostEmail: string; start: string; eventId: string; cancelUrl?: string; rescheduleUrl?: string };

/** The chosen time isn't open any more (someone else took it, or it was never open). */
export class SlotUnavailableError extends Error {
  constructor(message = "That time is no longer available") { super(message); this.name = "SlotUnavailableError"; }
}
/** Calendly is set up in a way we can't book against (see the message). Not the prospect's fault. */
export class SchedulerConfigError extends Error {
  constructor(message: string) { super(message); this.name = "SchedulerConfigError"; }
}
/** The calendar service asked us to slow down. */
export class SchedulerBusyError extends Error {
  constructor(message = "The calendar service is busy") { super(message); this.name = "SchedulerBusyError"; }
}

export interface Scheduler {
  mode: "sandbox" | "calendly";
  /** Open start times (canonical ISO strings, UTC) on each calendar, from now. */
  openTimes(now?: number): Promise<Record<Pool, string[]>>;
  /** Who a booking on the setter calendar would go to, if that's known in advance (sandbox only). */
  peekSetter?(startIso: string): Promise<string | null>;
  book(pool: Pool, startIso: string, who: Invitee, meta: BookMeta): Promise<Booked>;
}

/** Canonical form used everywhere so times from different sources compare equal. */
export const toIso = (t: string | number) => new Date(t).toISOString();
