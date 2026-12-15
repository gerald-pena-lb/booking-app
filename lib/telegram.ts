/**
 * Telegram booking alerts. Off unless TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set.
 * TELEGRAM_CHAT_ID can hold several ids, comma separated. Sending never throws and never
 * delays a booking by more than a few seconds.
 */
import { CHOICE_QUESTIONS, SERVICES } from "./questions.ts";
import type { Answers, Decision } from "./routing.ts";
import type { Pool } from "./scheduler.ts";

export type AlertInput = {
  kind: "booked" | "nurture";
  name: string;
  email: string;
  phone?: string;
  /** The prospect's own time zone (IANA). */
  timezone: string;
  answers: Answers;
  detail?: string;
  decision: Decision;
  pool?: Pool;
  start?: string;
  host?: string;
  rescheduleUrl?: string;
  cancelUrl?: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const SIGN_OFF = "Can you dig it, sucka?!";

function day(iso: string, tz: string) {
  try { return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "short", day: "numeric" }).format(new Date(iso)); } catch { return iso; }
}
function clock(iso: string, tz: string) {
  try { return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)); } catch { return iso; }
}
const short = (s: string) => (s.length > 60 ? s.slice(0, 57) + "…" : s);

function answerLines(answers: Record<string, string> | undefined): string[] {
  const out: string[] = [];
  for (const q of CHOICE_QUESTIONS) {
    const o = q.options.find((x) => x.id === answers?.[q.id]);
    if (o) out.push(`  ${esc(short(q.prompt))} <i>${esc(o.label)}</i>`);
  }
  return out;
}

/**
 * The Telegram message (HTML) for one booking or nurture lead.
 * Booker T voice: a 1 to 2 sentence hype intro, a clean fact block in the middle, a one-line sign-off.
 */
export function formatAlert(a: AlertInput, yourTz = "America/New_York", now = Date.now()): string {
  const d = a.decision;
  const lines: string[] = [];
  const keptSetter = /kept the setter time/.test(d.reason);
  if (a.kind === "booked" && a.start) {
    const lastMinute = Date.parse(a.start) - now < 24 * 3_600_000;
    const intro = lastMinute
      ? "<b>Tell me you didn't just say that!</b> Last-minute booking, boss, this one's comin' in hot!"
      : a.pool === "alinka"
        ? "<b>SHUCKY DUCKY QUACK QUACK!</b> Look at that right there, boss, Alinka just got herself a main-event booking!"
        : pick([
          `<b>Ohhh yeah!</b> We makin' moves, champ! Another one locked in with ${esc(a.host ?? "the team")}!`,
          `<b>Let me tell you somethin'!</b> ${esc(a.host ?? "The team")} just got a new one in the ring, boss!`,
        ]);
    lines.push(intro, "");
    lines.push(`• <b>Client:</b> ${esc(a.name)}`);
    lines.push(`• <b>Date:</b> ${esc(day(a.start, yourTz))}`);
    lines.push(`• <b>Time:</b> ${esc(clock(a.start, yourTz))}${a.timezone && a.timezone !== yourTz ? ` (their time ${esc(clock(a.start, a.timezone))})` : ""}`);
    lines.push(`• <b>With:</b> ${esc(a.host ?? (a.pool === "alinka" ? "Alinka" : "a setter"))}${a.pool === "alinka" ? " (Author Interview)" : " (Book Consult Discovery)"}`);
    lines.push(`• <b>Contact:</b> ${[a.email, a.phone].filter(Boolean).map((x) => esc(x!)).join(" · ") || "none given"}`);
    lines.push(`• <b>Status:</b> Confirmed`);
    if (keptSetter) lines.push("• ⚠️ <b>Qualified for Alinka</b> but kept the setter time. Hand them on after the setter call.");
  } else {
    lines.push("<b>Tell me you didn't just say that!</b> This one tapped out before a call, boss. Parked on the nurture list.", "");
    lines.push(`• <b>Client:</b> ${esc(a.name)}`);
    lines.push(`• <b>Contact:</b> ${[a.email, a.phone].filter(Boolean).map((x) => esc(x!)).join(" · ") || "none given"}`);
    lines.push(`• <b>Status:</b> Not booked (nurture)`);
  }
  lines.push("");
  lines.push(`<b>Scouting report:</b> score ${d.score}/12, ${d.route === "alinka" ? "Alinka" : d.route === "setter" ? "setter" : "nurture"} route. ${esc(d.reason)}`);
  lines.push(`<b>Service:</b> ${esc(SERVICES[d.primary])}${d.secondary ? ` + ${esc(SERVICES[d.secondary])}` : ""}`);
  lines.push(...answerLines(a.answers));
  if (d.keyQuote) lines.push(`💬 "${esc(d.keyQuote)}"`);
  if (d.redFlags.length) lines.push(`🚩 ${esc(d.redFlags.join(", "))}`);
  const links = [a.rescheduleUrl && `<a href="${esc(a.rescheduleUrl)}">Reschedule</a>`, a.cancelUrl && `<a href="${esc(a.cancelUrl)}">Cancel</a>`].filter(Boolean);
  if (links.length) lines.push(links.join(" · "));
  lines.push("");
  lines.push(a.kind === "booked" ? `The schedule's lookin' championship ready! ${SIGN_OFF}` : `We'll get the next one, champ. ${SIGN_OFF}`);
  return lines.join("\n").slice(0, 4000); // Telegram's limit is 4096
}

export type ProgressInput = {
  event: "started" | "left";
  name: string;
  email: string;
  phone?: string;
  /** The time they picked, if any. */
  slot?: string;
  /** Option ids answered so far, by question id. */
  answers?: Record<string, string>;
};

/** "Someone started" and "someone left without booking" alerts, in Booker T's voice. */
export function formatProgress(p: ProgressInput, yourTz = "America/New_York"): string {
  const contact = [p.email, p.phone].filter(Boolean).map((x) => esc(x!)).join(" · ") || "none given";
  if (p.event === "started") {
    return [
      pick(["<b>Ohhh yeah!</b> Somebody's steppin' into the ring, boss!", "<b>Look at that right there!</b> Fresh contender just filled the form, champ!"]),
      "",
      `• <b>Client:</b> ${esc(p.name || "Unknown")}`,
      `• <b>Contact:</b> ${contact}`,
      `• <b>Status:</b> Picking a time now`,
      "",
      `I'll holler the second they book or bounce. ${SIGN_OFF}`,
    ].join("\n");
  }
  const answered = answerLines(p.answers);
  const lines = [
    "<b>Tell me you didn't just say that!</b> They walked out before the bell, boss.",
    "",
    `• <b>Client:</b> ${esc(p.name || "Unknown")}`,
    `• <b>Contact:</b> ${contact}`,
    `• <b>Picked:</b> ${p.slot && !Number.isNaN(Date.parse(p.slot)) ? `${esc(day(p.slot, yourTz))}, ${esc(clock(p.slot, yourTz))}` : "No time yet"}`,
    `• <b>Answered:</b> ${answered.length} of ${CHOICE_QUESTIONS.length} questions`,
    `• <b>Status:</b> Not booked`,
  ];
  if (answered.length) lines.push("", ...answered);
  lines.push("", `Worth a follow-up, player. ${SIGN_OFF}`);
  return lines.join("\n").slice(0, 4000);
}

/** Sends `html` to every chat in TELEGRAM_CHAT_ID. Returns how many sends succeeded. */
export async function sendTelegram(html: string, env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Promise<number> {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chats = (env.TELEGRAM_CHAT_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!token || !chats.length) return 0;
  let ok = 0;
  await Promise.all(chats.map(async (chat_id) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 9000);
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
        signal: ctl.signal,
      });
      if (res.ok) ok++;
      else console.error(`Telegram alert to ${chat_id} failed: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
    } catch (e) {
      console.error(`Telegram alert to ${chat_id} failed: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
  }));
  return ok;
}

export const telegramEnabled = (env: Record<string, string | undefined> = process.env) => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
