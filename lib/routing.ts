import { PRIORITY_HOST, QUESTIONS, ROUND_ROBIN_POOL, type Answers, type HostId } from "./config.ts";

export type Route = { rule: "all-yes" | "round-robin"; reason: string; candidates: HostId[] };

/**
 * Routing rule:
 *   - all three answers are "y"          -> Alinka
 *   - anything else (any "n", or any question unanswered) -> round robin Alain / Luis
 */
export function route(answers: Answers): Route {
  const allYes = QUESTIONS.every((q) => answers[q.id] === "y");
  if (allYes) {
    return { rule: "all-yes", reason: "3 of 3 answers were Y", candidates: [PRIORITY_HOST] };
  }
  const yes = QUESTIONS.filter((q) => answers[q.id] === "y").length;
  const unanswered = QUESTIONS.filter((q) => !answers[q.id]).length;
  return {
    rule: "round-robin",
    reason: `${yes} of 3 Y, ${unanswered} unanswered -> round robin`,
    candidates: [...ROUND_ROBIN_POOL],
  };
}

/**
 * Round robin: among candidates who are free, pick the one with the fewest
 * round-robin bookings so far (ties -> pool order). Stateless apart from the counts.
 */
export function pickRoundRobin(free: HostId[], counts: Record<string, number>): HostId | null {
  if (free.length === 0) return null;
  return [...free].sort((a, b) => (counts[a] ?? 0) - (counts[b] ?? 0) || ROUND_ROBIN_POOL.indexOf(a) - ROUND_ROBIN_POOL.indexOf(b))[0];
}
