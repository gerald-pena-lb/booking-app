/** SERVER ONLY. Point values from the intake spec (max 12). Never import from a client component. */
export const POINTS: Record<string, Record<string, number>> = {
  q1: { a: 0, b: 1, c: 2, d: 2 },
  // q2 is computed in routing.ts: specific/measurable own words = 2, general = 1, "not sure" = 0
  q3: { a: 0, b: 1, c: 2 },
  q4: { a: 2, b: 2, c: 1, d: 0 },
  q5: { a: 2, b: 2, c: 0, d: 0 },
  q6: { a: 0, b: 1, c: 2, d: 1 },
};
export const MAX_SCORE = 12;
/** Direct-to-Alinka bar. All of these must hold, otherwise setter. */
export const ALINKA_MIN_SCORE = 9;
