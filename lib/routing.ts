import { ROUND_ROBIN_POOL, type HostId } from "./config.ts";
import { CHOICE_QUESTIONS, END_MESSAGES, SERVICES, type ServiceId } from "./questions.ts";
import { ALINKA_MIN_SCORE, MAX_SCORE, POINTS } from "./scoring.ts";

/** question id -> option letter */
export type Answers = Record<string, string>;

export type Decision = {
  route: "alinka" | "setter" | "nurture";
  complete: boolean;
  score: number;
  primary: ServiceId;
  secondary: ServiceId | null;
  /** One line naming the rule(s) that failed (or that it passed). */
  reason: string;
  redFlags: string[];
  keyQuote: string;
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

/** Q2 points: "not sure" = 0; own words with a number in them (measurable) = 2; otherwise 1. */
function q2Points(a: Answers, detail: string): number {
  if (!a.q2 || a.q2 === "f") return 0;
  return /\d/.test(detail) ? 2 : 1;
}

/** Service matching, in the order given in the spec, plus fallbacks for combinations it doesn't cover. */
export function matchService(a: Answers): { primary: ServiceId; secondary: ServiceId | null } {
  const noBook = ["a", "b", "c"].includes(a.q1);
  const hasBook = a.q1 === "d";
  if (noBook && a.q2 === "a") return { primary: "book", secondary: null };
  if (a.q2 === "b") return { primary: "content", secondary: null };
  if (a.q2 === "c") return { primary: "speaking", secondary: null };
  if (hasBook && a.q2 === "d" && ["b", "c"].includes(a.q3)) return { primary: "conversion", secondary: null };
  if (a.q2 === "e" && a.q3 === "c" && a.q6 === "c") return { primary: "full", secondary: null };
  if (noBook && a.q2 === "d") return { primary: "book", secondary: "conversion" };
  // Fallbacks (not in the spec):
  if (a.q2 === "e") return { primary: noBook ? "book" : "content", secondary: "full" };
  if (hasBook && (a.q2 === "a" || a.q2 === "d")) return { primary: "content", secondary: null };
  return { primary: "tbd", secondary: null };
}

export function route(answers: Answers, detail = ""): Decision {
  const a = answers;
  const complete = CHOICE_QUESTIONS.every((q) => a[q.id]);
  const pts = (id: string) => POINTS[id]?.[a[id]] ?? 0;
  const score = pts("q1") + q2Points(a, detail) + pts("q3") + pts("q4") + pts("q5") + pts("q6");
  const { primary, secondary } = matchService(a);

  const redFlags: string[] = [];
  if (a.q5 === "c" || a.q5 === "d") redFlags.push("missing decision maker");
  if (a.q6 === "a" || a.q6 === "d") redFlags.push("budget gap");
  if (a.q2 === "f" || (a.q2 && q2Points(a, detail) < 2)) redFlags.push("vague goal");
  if (a.q4 === "d") redFlags.push("just exploring");
  const contradictory = (a.q3 === "a" && a.q2 === "d") || (a.q3 === "a" && a.q6 === "c");
  if (contradictory) redFlags.push("contradictory answers");
  if (!complete) redFlags.push("did not finish");

  const base = { complete, score, primary, secondary, redFlags, keyQuote: detail.trim() };

  // Disqualify flag: no business + lowest budget + just exploring -> nurture, no call booked.
  if (a.q3 === "a" && a.q6 === "a" && a.q4 === "d") {
    return { ...base, route: "nurture", reason: "Q3=a, Q6=a and Q4=d: no business yet, lowest budget, just exploring" };
  }

  const failed: string[] = [];
  if (!complete) failed.push("did not finish the questions");
  if (score < ALINKA_MIN_SCORE) failed.push(`score ${score} is under ${ALINKA_MIN_SCORE}`);
  if (!["a", "b"].includes(a.q5)) failed.push("decision maker not on the call (Q5)");
  if (!["a", "b"].includes(a.q4)) failed.push("not in motion within 90 days (Q4)");
  if (!["b", "c"].includes(a.q6)) failed.push("budget in the lowest band or unclear (Q6)");
  if (a.q2 === "f") failed.push("goal unclear (Q2)");
  if (contradictory) failed.push("contradictory answers");

  if (failed.length === 0) return { ...base, route: "alinka", reason: `all four Alinka rules passed (score ${score}/${MAX_SCORE})` };
  return { ...base, route: "setter", reason: `failed: ${failed.join("; ")}` };
}

/** The message shown to the prospect at the end. */
export function endMessage(d: Decision): string {
  if (d.route === "alinka") return END_MESSAGES.alinka(SERVICES[d.primary]);
  if (d.route === "nurture") return END_MESSAGES.nurture;
  return END_MESSAGES.setter;
}

/**
 * The internal output block from the spec (never shown to the prospect).
 * `setter` is the assigned setter's name; when the calendar assigns one itself and it isn't known yet, leave it out.
 */
export function outputBlock(name: string, a: Answers, d: Decision, setter?: string): string {
  const L = (id: string) => (a[id] ?? "-");
  const routeLine =
    d.route === "alinka" ? "DIRECT TO ALINKA" : d.route === "nurture" ? "NURTURE" : `SETTER: ${setter ?? "assigned by the round robin"}`;
  return [
    `PROSPECT: ${name}`,
    `ANSWERS: Q1 ${L("q1")} | Q2 ${L("q2")} | Q3 ${L("q3")} | Q4 ${L("q4")} | Q5 ${L("q5")} | Q6 ${L("q6")}`,
    `SCORE: ${d.score}/${MAX_SCORE}`,
    `PRIMARY SERVICE: ${SERVICES[d.primary]}`,
    `SECONDARY SERVICE: ${d.secondary ? SERVICES[d.secondary] : "none"}`,
    `ROUTE: ${routeLine}`,
    `ROUTE REASON: ${d.reason}`,
    `KEY QUOTE: ${d.keyQuote || "none given"}`,
    `RED FLAGS: ${d.redFlags.length ? d.redFlags.join(", ") : "none"}`,
  ].join("\n");
}

/**
 * Setter round robin. Prefer the setter who did NOT get the last setter booking;
 * if they're not free at the chosen time, use the other one; if neither is free, null.
 * (The prospect picks the time first, so the spec's "no slot in 48 hours" step collapses to "free at that time".)
 */
export function pickSetter(free: HostId[], lastSetter: HostId | null): HostId | null {
  const order = lastSetter ? [...ROUND_ROBIN_POOL].sort((x) => (x === lastSetter ? 1 : -1)) : [...ROUND_ROBIN_POOL];
  return order.find((h) => free.includes(h)) ?? null;
}
