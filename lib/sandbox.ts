import type { CalendarProvider } from "./calendar.ts";
import { HOSTS, PRIORITY_HOST, ROUND_ROBIN_POOL, type HostId } from "./config.ts";
import { pickSetter } from "./routing.ts";
import { SlotUnavailableError, toIso, type Pool, type Scheduler } from "./scheduler.ts";
import { generateSlots, slotEnd } from "./slots.ts";

const POOLS: Record<Pool, HostId[]> = { alinka: [PRIORITY_HOST], setter: ROUND_ROBIN_POOL };

/** In-memory scheduler over the per-host sandbox calendar. Does its own setter round robin. */
export function createSandboxScheduler(cal: CalendarProvider): Scheduler {
  const freeHosts = async (pool: Pool, start: number) => {
    const out: HostId[] = [];
    for (const h of POOLS[pool]) if (await cal.isFree(h, start, slotEnd(start))) out.push(h);
    return out;
  };
  /** The setter who did NOT get the last setter booking, if free at that time. */
  async function nextSetter(start: number): Promise<HostId | null> {
    const events = await cal.listEvents();
    const last = events.filter((e) => e.routedBy === "setter").sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)).at(-1)?.host ?? null;
    return pickSetter(await freeHosts("setter", start), last);
  }
  return {
    mode: "sandbox",
    async openTimes(now = Date.now()) {
      const out: Record<Pool, string[]> = { alinka: [], setter: [] };
      for (const s of generateSlots(now)) {
        for (const pool of ["alinka", "setter"] as Pool[]) if ((await freeHosts(pool, s)).length) out[pool].push(toIso(s));
      }
      return out;
    },
    async peekSetter(startIso) {
      const h = await nextSetter(Date.parse(startIso));
      return h ? HOSTS[h].name : null;
    },
    async book(pool, startIso, who, meta) {
      const start = Date.parse(startIso);
      const host = pool === "alinka" ? ((await freeHosts("alinka", start))[0] ?? null) : await nextSetter(start);
      if (!host) throw new SlotUnavailableError();
      const ev = await cal.createEvent({
        host, start, end: slotEnd(start),
        title: meta.title,
        attendee: { name: `${who.firstName} ${who.lastName}`.trim() },
        routedBy: pool === "alinka" ? "alinka" : "setter",
        score: meta.score,
        notes: meta.notes,
      });
      return { host: HOSTS[host].name, hostEmail: HOSTS[host].email, start: startIso, eventId: ev.id };
    },
  };
}
