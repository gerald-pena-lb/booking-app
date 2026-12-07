/**
 * The booking decision, on top of two calendars:
 *   - Round robin (Alain + Luis)
 *   - Alinka
 * The time picker shows the union. If a prospect qualifies for Alinka but their chosen time is only
 * open on the round robin calendar, nothing is booked yet: they're offered Alinka's availability,
 * and the original time is only booked if they decline.
 */
import type { CalendarProvider, CalEvent } from "./calendar.ts";
import { HOSTS, PRIORITY_HOST, ROUND_ROBIN_POOL, type HostId } from "./config.ts";
import { END_MESSAGES, SERVICES } from "./questions.ts";
import { endMessage, outputBlock, pickSetter, route, type Answers, type Decision } from "./routing.ts";
import { generateSlots, slotEnd } from "./slots.ts";

export type BookInput = {
  firstName: string;
  lastName: string;
  answers: Answers;
  detail: string;
  /** UTC ms of the chosen time. Not needed for nurture. */
  slot?: number;
  /** "alinka": book the Alinka time in `slot`. "keep": the prospect declined the offer, book the setter time. */
  choice?: "alinka" | "keep";
};

export type BookOutcome =
  | { kind: "nurture"; message: string; output: string; log: string[] }
  | { kind: "booked"; event: CalEvent; host: string; hostEmail: string; message: string; output: string; log: string[] }
  | { kind: "offer"; setter: string; originalSlot: string; alinkaSlots: string[]; log: string[] }
  | { kind: "reschedule"; pool: "alinka" | "setter"; slots: string[]; message: string; log: string[] }
  | { kind: "error"; status: number; error: string; log: string[] };

const freeIn = async (cal: CalendarProvider, pool: HostId[], start: number, end: number) => {
  const free: HostId[] = [];
  for (const h of pool) if (await cal.isFree(h, start, end)) free.push(h);
  return free;
};

/** ISO times (from now) when anyone in `pool` is free. */
export async function slotsFor(cal: CalendarProvider, pool: HostId[], now = Date.now()): Promise<string[]> {
  const out: string[] = [];
  for (const s of generateSlots(now)) if ((await freeIn(cal, pool, s, slotEnd(s))).length) out.push(new Date(s).toISOString());
  return out;
}

/** For the time picker: each time, and which of the two calendars is open then. */
export async function availability(cal: CalendarProvider, now = Date.now()) {
  const out: { t: string; alinka: boolean; setter: boolean }[] = [];
  for (const s of generateSlots(now)) {
    const alinka = (await freeIn(cal, [PRIORITY_HOST], s, slotEnd(s))).length > 0;
    const setter = (await freeIn(cal, ROUND_ROBIN_POOL, s, slotEnd(s))).length > 0;
    if (alinka || setter) out.push({ t: new Date(s).toISOString(), alinka, setter });
  }
  return out;
}

/** Who the round robin would give this time to (the setter who did NOT get the last setter booking), or null. */
export async function nextSetter(cal: CalendarProvider, start: number, end: number): Promise<HostId | null> {
  const events = await cal.listEvents();
  const last = events.filter((e) => e.routedBy === "setter").sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)).at(-1)?.host ?? null;
  return pickSetter(await freeIn(cal, ROUND_ROBIN_POOL, start, end), last);
}

export async function handleBooking(cal: CalendarProvider, input: BookInput, now = Date.now()): Promise<BookOutcome> {
  const name = `${input.firstName} ${input.lastName}`.trim();
  const d = route(input.answers, input.detail);
  const log: string[] = [`Route: ${d.route.toUpperCase()}`, `Why: ${d.reason}`];

  if (d.route === "nurture") {
    return { kind: "nurture", message: endMessage(d), output: outputBlock(name, input.answers, d), log };
  }
  if (input.slot === undefined || Number.isNaN(input.slot)) return { kind: "error", status: 400, error: "slot is required", log };
  const start = input.slot;
  const end = slotEnd(start);
  const startIso = new Date(start).toISOString();

  async function book(host: HostId, reason: string): Promise<BookOutcome> {
    const final: Decision = { ...d, route: host === PRIORITY_HOST ? "alinka" : "setter", reason };
    const output = outputBlock(name, input.answers, final, host);
    log.push(`Assigned to ${HOSTS[host].name}`);
    const event = await cal.createEvent({
      host, start, end,
      title: `${SERVICES[d.primary]}: ${name}`,
      attendee: { name },
      routedBy: final.route === "alinka" ? "alinka" : "setter",
      score: d.score,
      notes: output,
    });
    return { kind: "booked", event, host: HOSTS[host].name, hostEmail: HOSTS[host].email, message: endMessage(final), output, log };
  }
  const reschedule = async (pool: "alinka" | "setter", message: string): Promise<BookOutcome> => {
    const slots = await slotsFor(cal, pool === "alinka" ? [PRIORITY_HOST] : ROUND_ROBIN_POOL, now);
    if (!slots.length) return { kind: "error", status: 409, error: "There are no open times right now. Please try again later.", log };
    log.push(`No ${pool === "alinka" ? "Alinka" : "setter"} availability at ${startIso}: asking for another time`);
    return { kind: "reschedule", pool, slots, message, log };
  };

  // The prospect took the offer: book Alinka at the time they picked from her calendar.
  if (input.choice === "alinka") {
    if (d.route !== "alinka") return { kind: "error", status: 400, error: "That option isn't available.", log };
    if (await cal.isFree(PRIORITY_HOST, start, end)) return book(PRIORITY_HOST, `${d.reason}; took the offer to book Alinka directly`);
    return reschedule("alinka", "That time was just taken. Here are the times open with our co-founder.");
  }

  if (d.route === "alinka" && !input.choice) {
    if (await cal.isFree(PRIORITY_HOST, start, end)) return book(PRIORITY_HOST, d.reason);
    // Qualified for Alinka, but this time is only on the round robin calendar. Hold off: offer her calendar first.
    const setter = await nextSetter(cal, start, end);
    if (!setter) return reschedule("alinka", "That time isn't available. Here are the times open with our co-founder.");
    const alinkaSlots = await slotsFor(cal, [PRIORITY_HOST], now);
    if (!alinkaSlots.length) return book(setter, `${d.reason}; Alinka has no open times, so booked a setter to hand on`);
    log.push(`Alinka not free at ${startIso}; ${HOSTS[setter].name} would have it. Nothing booked yet: offering Alinka's times`);
    return { kind: "offer", setter: HOSTS[setter].name, originalSlot: startIso, alinkaSlots, log };
  }

  // Setter route, or a ready prospect who declined the offer ("keep").
  const setter = await nextSetter(cal, start, end);
  if (!setter) return reschedule("setter", "That time isn't available. Here are the times open with our team.");
  const reason = d.route === "alinka" ? `${d.reason}; offered Alinka's calendar and kept the setter time. Send on to Alinka after the setter call` : d.reason;
  return book(setter, reason);
}

export { END_MESSAGES };
