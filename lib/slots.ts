import { DAYS_AHEAD, DAY_END_HOUR, DAY_START_HOUR, SLOT_MINUTES, TZ_OFFSET_HOURS } from "./config.ts";

const MIN = 60_000;

/** All bookable slot start times (UTC ms) in the booking window: weekdays, Dubai working hours. */
export function generateSlots(now = Date.now()): number[] {
  const offset = TZ_OFFSET_HOURS * 60 * MIN;
  const local = new Date(now + offset); // "wall clock" in Dubai, read via UTC getters
  const dayZero = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const out: number[] = [];
  for (let d = 0; d < DAYS_AHEAD; d++) {
    const dayStart = dayZero + d * 24 * 60 * MIN;
    const dow = new Date(dayStart).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    for (let m = DAY_START_HOUR * 60; m < DAY_END_HOUR * 60; m += SLOT_MINUTES) {
      const start = dayStart + m * MIN - offset;
      if (start > now + 60 * MIN) out.push(start); // need >=1h notice
    }
  }
  return out;
}
export const slotEnd = (start: number) => start + SLOT_MINUTES * MIN;
