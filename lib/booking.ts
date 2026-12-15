/**
 * The booking decision, on top of two calendars (see lib/scheduler.ts):
 *   - Round robin ("setter": Alain + Luis)
 *   - Alinka
 * The time picker shows the union. If a prospect qualifies for Alinka but their chosen time is only
 * open on the round robin calendar, nothing is booked yet: they're offered Alinka's availability,
 * and the original time is only booked if they decline.
 */
import { PRIORITY_HOST } from "./config.ts";
import { SERVICES } from "./questions.ts";
import { endMessage, outputBlock, route, type Answers, type Decision } from "./routing.ts";
import { SlotUnavailableError, toIso, type Pool, type Scheduler } from "./scheduler.ts";

export type BookInput = {
  firstName: string;
  lastName: string;
  email: string;
  /** International form, e.g. "+15551234567". Answers the Calendly phone question. */
  phone?: string;
  timezone: string;
  answers: Answers;
  detail: string;
  /** The chosen time (ISO). Not needed for nurture. */
  slot?: string;
  /** "alinka": book the Alinka time in `slot`. "keep": the prospect declined the offer, book the setter time. */
  choice?: "alinka" | "keep";
};

export type BookOutcome =
  | { kind: "nurture"; message: string; output: string; log: string[]; decision: Decision }
  | { kind: "booked"; host: string; hostEmail: string; cancelUrl?: string; rescheduleUrl?: string; message: string; output: string; log: string[]; pool: Pool; start: string; decision: Decision }
  | { kind: "offer"; setter: string | null; originalSlot: string; alinkaSlots: string[]; log: string[] }
  | { kind: "reschedule"; pool: Pool; slots: string[]; message: string; log: string[] }
  | { kind: "error"; status: number; error: string; log: string[] };

/** For the time picker: each time, and which of the two calendars is open then. */
export async function availability(sch: Scheduler, now = Date.now()) {
  const open = await sch.openTimes(now);
  const alinka = new Set(open.alinka);
  const setter = new Set(open.setter);
  return [...new Set([...open.alinka, ...open.setter])].sort().map((t) => ({ t, alinka: alinka.has(t), setter: setter.has(t) }));
}

export async function handleBooking(sch: Scheduler, input: BookInput, now = Date.now()): Promise<BookOutcome> {
  const name = `${input.firstName} ${input.lastName}`.trim();
  const d = route(input.answers, input.detail);
  const log: string[] = [`Route: ${d.route.toUpperCase()}`, `Why: ${d.reason}`];

  if (d.route === "nurture") {
    return { kind: "nurture", message: endMessage(d), output: outputBlock(name, input.answers, d), log, decision: d };
  }
  if (!input.slot || Number.isNaN(Date.parse(input.slot))) return { kind: "error", status: 400, error: "slot is required", log };
  const startIso = toIso(input.slot);
  const who = { firstName: input.firstName, lastName: input.lastName, email: input.email, phone: input.phone || undefined, timezone: input.timezone };

  const open = await sch.openTimes(now);
  const isOpen = (pool: Pool) => open[pool].includes(startIso);

  const reschedule = async (pool: Pool, message: string): Promise<BookOutcome> => {
    const slots = (await sch.openTimes(now))[pool];
    if (!slots.length) return { kind: "error", status: 409, error: "There are no open times right now. Please try again later.", log };
    log.push(`No ${pool === "alinka" ? "Alinka" : "setter"} availability at ${startIso}: asking for another time`);
    return { kind: "reschedule", pool, slots, message, log };
  };

  async function book(pool: Pool, reason: string): Promise<BookOutcome> {
    const final: Decision = { ...d, route: pool === "alinka" ? "alinka" : "setter", reason };
    // Written before booking so it can travel with the booking; the setter may not be known yet (Calendly assigns it).
    const setterName = pool === "setter" ? ((await sch.peekSetter?.(startIso)) ?? undefined) : undefined;
    const notes = outputBlock(name, input.answers, final, setterName);
    try {
      const b = await sch.book(pool, startIso, who, { title: `${SERVICES[d.primary]}: ${name}`, notes, score: d.score });
      log.push(`Assigned to ${b.host}`);
      const output = pool === "setter" ? outputBlock(name, input.answers, final, b.host) : notes;
      return { kind: "booked", host: b.host, hostEmail: b.hostEmail, cancelUrl: b.cancelUrl, rescheduleUrl: b.rescheduleUrl, message: endMessage(final), output, log, pool, start: startIso, decision: final };
    } catch (err) {
      if (err instanceof SlotUnavailableError) return reschedule(pool, "That time was just taken. Here are the times that are open.");
      throw err;
    }
  }

  // The prospect took the offer: book Alinka at the time they picked from her calendar.
  if (input.choice === "alinka") {
    if (d.route !== "alinka") return { kind: "error", status: 400, error: "That option isn't available.", log };
    if (isOpen("alinka")) return book("alinka", `${d.reason}; took the offer to book Alinka directly`);
    return reschedule("alinka", "That time was just taken. Here are the times open with our co-founder.");
  }

  if (d.route === "alinka" && !input.choice) {
    if (isOpen("alinka")) return book("alinka", d.reason);
    // Qualified for Alinka, but this time is only on the round robin calendar. Hold off: offer her calendar first.
    if (!isOpen("setter")) return reschedule("alinka", "That time isn't available. Here are the times open with our co-founder.");
    if (!open.alinka.length) return book("setter", `${d.reason}; Alinka has no open times, so booked a setter to hand on`);
    const setter = (await sch.peekSetter?.(startIso)) ?? null;
    log.push(`Alinka not free at ${startIso}${setter ? `; ${setter} would have it` : ""}. Nothing booked yet: offering Alinka's times`);
    return { kind: "offer", setter, originalSlot: startIso, alinkaSlots: open.alinka, log };
  }

  // Setter route, or a ready prospect who declined the offer ("keep").
  if (!isOpen("setter")) return reschedule("setter", "That time isn't available. Here are the times open with our team.");
  const reason = d.route === "alinka" ? `${d.reason}; offered Alinka's calendar and kept the setter time. Send on to Alinka after the setter call` : d.reason;
  return book("setter", reason);
}

export { PRIORITY_HOST };
