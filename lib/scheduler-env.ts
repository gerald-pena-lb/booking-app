import { calendar } from "./calendar.ts";
import { calendlyConfigFromEnv, createCalendlyScheduler } from "./calendly.ts";
import { createSandboxScheduler } from "./sandbox.ts";
import type { Scheduler } from "./scheduler.ts";

const sandbox = createSandboxScheduler(calendar);
let calendly: { key: string; sch: Scheduler } | null = null;

/** Calendly when CALENDLY_TOKEN is set, otherwise the in-memory sandbox. Throws SchedulerConfigError if Calendly is half set up. */
export function getScheduler(): Scheduler {
  const cfg = calendlyConfigFromEnv();
  if (!cfg) return sandbox;
  const key = JSON.stringify(cfg);
  if (calendly?.key !== key) calendly = { key, sch: createCalendlyScheduler(cfg) };
  return calendly.sch;
}

/** Cheap check (no network) for the UI footer and the sandbox page. */
export const calendarMode = (): "sandbox" | "calendly" => (process.env.CALENDLY_TOKEN ? "calendly" : "sandbox");
