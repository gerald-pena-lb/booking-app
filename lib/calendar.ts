import type { HostId } from "./config.ts";
import { HOSTS } from "./config.ts";
import { generateSlots, slotEnd } from "./slots.ts";

export type CalEvent = {
  id: string;
  host: HostId;
  start: number;
  end: number;
  title: string;
  attendee?: { name: string };
  /** Why this host got the booking (for the demo log). */
  routedBy?: "ready" | "round-robin" | "fallback";
  /** Which Leaders Brands service the prospect is a fit for. */
  service?: string;
  /** Readiness score (0-18) and free-text vision, for the host's prep. */
  score?: number;
  notes?: string;
};

/**
 * The only surface the app needs from a calendar. SandboxCalendar implements it
 * in memory; a GoogleCalendar implementation (freebusy.query + events.insert)
 * can replace it without touching routing or UI.
 */
export interface CalendarProvider {
  isFree(host: HostId, start: number, end: number): Promise<boolean>;
  createEvent(e: Omit<CalEvent, "id">): Promise<CalEvent>;
  listEvents(): Promise<CalEvent[]>;
}

type Store = { events: CalEvent[]; seq: number };
const g = globalThis as unknown as { __sandboxCal?: Store };

function seed(): Store {
  const events: CalEvent[] = [];
  const slots = generateSlots();
  // Deterministic fake "existing meetings" so availability looks real:
  // Alinka is busy every 5th slot, Alain every 4th, Luis every 7th.
  const busy: [HostId, number][] = [["alinka", 5], ["alain", 4], ["luis", 7]];
  let seq = 0;
  slots.forEach((s, i) => {
    for (const [host, n] of busy) {
      if (i % n === 0) events.push({ id: `seed_${seq++}`, host, start: s, end: slotEnd(s), title: "Busy (existing meeting)" });
    }
  });
  return { events, seq };
}
const store = (): Store => (g.__sandboxCal ??= seed());

export const sandboxCalendar: CalendarProvider = {
  async isFree(host, start, end) {
    return !store().events.some((e) => e.host === host && e.start < end && e.end > start);
  },
  async createEvent(e) {
    const s = store();
    const ev = { ...e, id: `evt_${s.seq++}` };
    s.events.push(ev);
    console.log(`[sandbox-calendar] event for ${HOSTS[e.host].email}: ${e.title} @ ${new Date(e.start).toISOString()}`);
    return ev;
  },
  async listEvents() {
    return [...store().events].sort((a, b) => a.start - b.start);
  },
};

export const calendar: CalendarProvider = sandboxCalendar;
