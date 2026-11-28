/** SERVER ONLY. How answers are weighted. Never import this from a client component. */
import type { ServiceId } from "./questions.ts";

export const SCORES: Record<string, Record<string, number>> = {
  stage: { idea: 1, draft: 2, stalled: 3, unhappy: 3 },
  obstacle: { time: 3, how: 2, partner: 3, priority: 1 },
  // Subtle budget signal #1: have they paid for help before?
  tried: { nothing: 1, diy: 1, freelance: 2, pro: 3 },
  cost: { revenue: 3, credibility: 3, story: 2, little: 0 },
  timeline: { now: 3, soon: 2, year: 1, explore: 0 },
  // Subtle budget signal #2: how do they make investment decisions?
  decision: { fast: 3, team: 2, shop: 1, lean: 0 },
};
export const SCORED_IDS = Object.keys(SCORES);
export const BUDGET_IDS = ["tried", "decision"] as const;

/** Ready = finished all questions AND clears all three bars. */
export const THRESHOLDS = { total: 12, budget: 4, timeline: 1 };

export const GOAL_TO_SERVICE: Record<string, ServiceId> = {
  book: "book",
  ghost: "book",
  brand: "brand",
  writing: "brand",
};
