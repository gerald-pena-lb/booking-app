export type HostId = "alinka" | "alain" | "luis";

export const HOSTS: Record<HostId, { name: string; email: string }> = {
  alinka: { name: "Alinka", email: "alinka@sandbox.test" },
  alain: { name: "Alain", email: "alain@sandbox.test" },
  luis: { name: "Luis", email: "luis@sandbox.test" },
};

/** Hosts in the round-robin pool (everyone who isn't the priority host). */
export const ROUND_ROBIN_POOL: HostId[] = ["alain", "luis"];
/** Gets the booking only when all three answers are "y". */
export const PRIORITY_HOST: HostId = "alinka";

export const QUESTIONS = [
  { id: "who", label: "Who are you?" },
  { id: "where", label: "Where are you?" },
  { id: "when", label: "When are you?" },
] as const;
export type QuestionId = (typeof QUESTIONS)[number]["id"];
export type Answer = "y" | "n";
export type Answers = Partial<Record<QuestionId, Answer>>;

// Working hours are Dubai time (UTC+4, no DST). Weekends are Sat/Sun.
export const TZ_OFFSET_HOURS = 4;
export const DAY_START_HOUR = 9;
export const DAY_END_HOUR = 17;
export const SLOT_MINUTES = 30;
export const DAYS_AHEAD = 14;
