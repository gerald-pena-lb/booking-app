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

const BOT = "🤖 <b>Booker T</b>";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function when(iso: string, tz: string) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso));
  } catch {
    return new Date(iso).toUTCString();
  }
}

/** The Telegram message (HTML) for one booking or nurture lead. */
export function formatAlert(a: AlertInput, yourTz = "America/New_York"): string {
  const d = a.decision;
  const lines: string[] = [];
  lines.push(BOT);
  if (a.kind === "booked") {
    const who = a.pool === "alinka" ? "Alinka" : `Setter (${a.host ?? "round robin"})`;
    lines.push(`✅ <b>Booked: ${esc(who)}</b>`);
  } else {
    lines.push(`❌ <b>Not booked: nurture lead</b>`);
  }
  lines.push(`<b>${esc(a.name)}</b>`);
  lines.push([a.email, a.phone].filter(Boolean).map((x) => esc(x!)).join(" · ") || "no contact details");
  if (a.kind === "booked" && a.start) {
    lines.push("");
    lines.push(`🕑 ${esc(when(a.start, yourTz))}`);
    if (a.timezone && a.timezone !== yourTz) lines.push(`   Prospect's time: ${esc(when(a.start, a.timezone))}`);
    if (a.host) lines.push(`👤 Host: ${esc(a.host)}`);
  }
  lines.push("");
  lines.push(`<b>Route:</b> ${d.route === "alinka" ? "Alinka" : d.route === "setter" ? "Setter" : "Nurture"} · score ${d.score}/12`);
  lines.push(`<b>Why:</b> ${esc(d.reason)}`);
  if (/kept the setter time/.test(d.reason)) lines.push("⚠️ Qualified for Alinka but kept the setter time. Hand on to Alinka after the setter call.");
  lines.push(`<b>Service:</b> ${esc(SERVICES[d.primary])}${d.secondary ? ` + ${esc(SERVICES[d.secondary])}` : ""}`);
  lines.push("");
  lines.push("<b>Answers</b>");
  for (const q of CHOICE_QUESTIONS) {
    const o = q.options.find((x) => x.id === a.answers[q.id]);
    lines.push(`• ${esc(q.prompt.length > 60 ? q.prompt.slice(0, 57) + "…" : q.prompt)}\n   ${o ? esc(o.label) : "not answered"}`);
  }
  if (d.keyQuote) lines.push(`\n💬 "${esc(d.keyQuote)}"`);
  if (d.redFlags.length) lines.push(`🚩 ${esc(d.redFlags.join(", "))}`);
  const links = [a.rescheduleUrl && `<a href="${esc(a.rescheduleUrl)}">Reschedule</a>`, a.cancelUrl && `<a href="${esc(a.cancelUrl)}">Cancel</a>`].filter(Boolean);
  if (links.length) lines.push(`\n${links.join(" · ")}`);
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

/** "Someone started" and "someone left without booking" alerts. */
export function formatProgress(p: ProgressInput, yourTz = "America/New_York"): string {
  const lines = [BOT];
  lines.push(p.event === "started" ? "👀 <b>New prospect from the routing form</b>" : "🚪 <b>Left without booking</b>");
  lines.push(`<b>${esc(p.name || "Unknown name")}</b>`);
  lines.push([p.email, p.phone].filter(Boolean).map((x) => esc(x!)).join(" · ") || "no contact details");
  if (p.event === "started") {
    lines.push("", "Now picking a time. I'll tell you if they book or not.");
    return lines.join("\n");
  }
  lines.push("");
  lines.push(p.slot && !Number.isNaN(Date.parse(p.slot)) ? `Picked: ${esc(when(p.slot, yourTz))} (not booked)` : "Hadn't picked a time yet.");
  const answered = CHOICE_QUESTIONS.filter((q) => q.options.some((o) => o.id === p.answers?.[q.id]));
  lines.push(`Answered ${answered.length} of ${CHOICE_QUESTIONS.length} questions${answered.length ? ":" : "."}`);
  for (const q of answered) {
    const o = q.options.find((x) => x.id === p.answers![q.id])!;
    lines.push(`• ${esc(q.prompt.length > 60 ? q.prompt.slice(0, 57) + "…" : q.prompt)}\n   ${esc(o.label)}`);
  }
  lines.push("", "Worth a follow-up.");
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
