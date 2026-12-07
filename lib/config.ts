export type HostId = "alinka" | "alain" | "luis";

export const HOSTS: Record<HostId, { name: string; email: string }> = {
  alinka: { name: "Alinka", email: "alinka@sandbox.test" },
  alain: { name: "Alain", email: "alain@sandbox.test" },
  luis: { name: "Luis", email: "luis@sandbox.test" },
};

/**
 * Two calendars, like the two Calendly event types:
 *   1. Round robin (setters): Alain + Luis
 *   2. Alinka's own calendar
 * The time picker shows the union of both.
 */
/** Hosts in the round-robin pool (everyone who isn't the priority host). */
export const ROUND_ROBIN_POOL: HostId[] = ["alain", "luis"];
/** Gets prospects who qualify as ready to move forward. */
export const PRIORITY_HOST: HostId = "alinka";

// Working hours are Dubai time (UTC+4, no DST). Weekends are Sat/Sun.
export const TZ_OFFSET_HOURS = 4;
export const DAY_START_HOUR = 9;
export const DAY_END_HOUR = 17;
export const SLOT_MINUTES = 30;
export const DAYS_AHEAD = 14;
