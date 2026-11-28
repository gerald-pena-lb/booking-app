import { PRIORITY_HOST, ROUND_ROBIN_POOL, type HostId } from "./config.ts";
import { CHOICE_QUESTIONS, type ServiceId } from "./questions.ts";
import { BUDGET_IDS, GOAL_TO_SERVICE, SCORED_IDS, SCORES, THRESHOLDS } from "./scoring.ts";

/** question id -> option id. Unknown/invalid values are ignored by clean(). */
export type Answers = Record<string, string>;

export type Route = {
  rule: "ready" | "round-robin";
  reason: string;
  candidates: HostId[];
  service: ServiceId;
  complete: boolean;
  score: number;
  budget: number;
};

/** Keep only answers that match a real question + option. */
export function clean(raw: unknown): Answers {
  const out: Answers = {};
  if (!raw || typeof raw !== "object") return out;
  for (const q of CHOICE_QUESTIONS) {
    const v = (raw as Record<string, unknown>)[q.id];
    if (typeof v === "string" && q.options.some((o) => o.id === v)) out[q.id] = v;
  }
  return out;
}

/**
 * Routing rule:
 *   - finished every question AND score/budget/timeline clear the bars -> Alinka
 *   - not ready, or didn't finish                                       -> round robin Alain / Luis
 * Service (book vs brand) comes from the first answer; unknown -> discovery call.
 */
export function route(answers: Answers): Route {
  const complete = CHOICE_QUESTIONS.every((q) => answers[q.id]);
  const pts = (id: string) => SCORES[id]?.[answers[id]] ?? 0;
  const score = SCORED_IDS.reduce((n, id) => n + pts(id), 0);
  const budget = BUDGET_IDS.reduce((n, id) => n + pts(id), 0);
  const timeline = pts("timeline");
  const service = GOAL_TO_SERVICE[answers.goal] ?? "discovery";
  const base = { service, complete, score, budget };

  if (!complete) {
    return { ...base, rule: "round-robin", candidates: [...ROUND_ROBIN_POOL], reason: "did not finish the questions" };
  }
  const ready = score >= THRESHOLDS.total && budget >= THRESHOLDS.budget && timeline >= THRESHOLDS.timeline;
  if (ready) {
    return { ...base, rule: "ready", candidates: [PRIORITY_HOST], reason: `ready: score ${score}/18, budget signal ${budget}/6` };
  }
  const why = [
    score < THRESHOLDS.total && `score ${score} < ${THRESHOLDS.total}`,
    budget < THRESHOLDS.budget && `budget signal ${budget} < ${THRESHOLDS.budget}`,
    timeline < THRESHOLDS.timeline && "no timeline",
  ].filter(Boolean).join(", ");
  return { ...base, rule: "round-robin", candidates: [...ROUND_ROBIN_POOL], reason: `not ready yet (${why})` };
}

/**
 * Round robin: among candidates who are free, pick the one with the fewest
 * round-robin bookings so far (ties -> pool order).
 */
export function pickRoundRobin(free: HostId[], counts: Record<string, number>): HostId | null {
  if (free.length === 0) return null;
  return [...free].sort((a, b) => (counts[a] ?? 0) - (counts[b] ?? 0) || ROUND_ROBIN_POOL.indexOf(a) - ROUND_ROBIN_POOL.indexOf(b))[0];
}
