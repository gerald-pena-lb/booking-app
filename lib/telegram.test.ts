import test from "node:test";
import assert from "node:assert/strict";
import { formatAlert, sendTelegram } from "./telegram.ts";
import type { Decision } from "./routing.ts";

const d: Decision = { route: "alinka", complete: true, score: 10, primary: "book", secondary: null, reason: "Score 10, founder, budget fits", redFlags: [], keyQuote: "I want 50 <talks> a year" } as Decision;
const base = { kind: "booked" as const, name: "Ada Lovelace", email: "ada@example.com", phone: "+15551234567", timezone: "Asia/Dubai", answers: { q1: "a" }, decision: d, pool: "alinka" as const, start: "2030-01-07T15:00:00.000Z", host: "Alinka Rutkowska", rescheduleUrl: "https://calendly.com/r/x", cancelUrl: "https://calendly.com/c/x" };

test("formatAlert: hype intro, clean fact block, sign-off", () => {
  const t = formatAlert(base, "America/New_York", Date.parse("2030-01-01T00:00:00Z"));
  assert.match(t, /^<b>SHUCKY DUCKY QUACK QUACK!<\/b>/);
  assert.match(t, /• <b>Client:<\/b> Ada Lovelace/);
  assert.match(t, /• <b>Date:<\/b> Monday, Jan 7/);
  assert.match(t, /• <b>Time:<\/b> 10:00 AM EST \(their time 7:00 PM GMT\+4\)/);
  assert.match(t, /• <b>With:<\/b> Alinka Rutkowska/);
  assert.match(t, /• <b>Contact:<\/b> ada@example\.com · \+15551234567/);
  assert.match(t, /• <b>Status:<\/b> Confirmed/);
  assert.match(t, /&lt;talks&gt;/);
  assert.match(t, /href="https:\/\/calendly\.com\/c\/x">Cancel/);
  assert.match(t, /Can you dig it, sucka\?!$/);
  assert.doesNotMatch(t, /—/);
});

test("formatAlert: last-minute, kept-setter flag, nurture", () => {
  const soon = formatAlert(base, "America/New_York", Date.parse("2030-01-07T10:00:00Z"));
  assert.match(soon, /^<b>Tell me you didn't just say that!<\/b> Last-minute/);
  const kept = formatAlert({ ...base, pool: "setter", host: "Luis", decision: { ...d, route: "setter", reason: "x; offered Alinka's calendar and kept the setter time. Send on" } }, "America/New_York", Date.parse("2030-01-01T00:00:00Z"));
  assert.match(kept, /Luis/);
  assert.match(kept, /Qualified for Alinka/);
  const n = formatAlert({ ...base, kind: "nurture", pool: undefined, start: undefined, decision: { ...d, route: "nurture" } });
  assert.match(n, /Status:<\/b> Not booked \(nurture\)/);
  assert.doesNotMatch(n, /Date:/);
});

test("sendTelegram: posts to every chat id, does nothing when not configured, never throws", async () => {
  const sent: any[] = [];
  const f = (async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
  assert.equal(await sendTelegram("hi", { TELEGRAM_BOT_TOKEN: "T", TELEGRAM_CHAT_ID: "1, 2" }, f), 2);
  assert.equal(sent[0].url, "https://api.telegram.org/botT/sendMessage");
  assert.deepEqual(sent.map((s) => s.body.chat_id).sort(), ["1", "2"]);
  assert.equal(sent[0].body.parse_mode, "HTML");
  assert.equal(await sendTelegram("hi", {}, f), 0);
  const boom = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
  assert.equal(await sendTelegram("hi", { TELEGRAM_BOT_TOKEN: "T", TELEGRAM_CHAT_ID: "1" }, boom), 0);
});

test("formatProgress: started and left-without-booking alerts", async () => {
  const { formatProgress } = await import("./telegram.ts");
  const s = formatProgress({ event: "started", name: "Ada Lovelace", email: "ada@example.com", phone: "+15551234567" });
  assert.match(s, /Client:<\/b> Ada Lovelace/);
  assert.match(s, /Picking a time now/);
  assert.match(s, /Can you dig it, sucka\?!$/);
  const l = formatProgress({ event: "left", name: "Ada Lovelace", email: "ada@example.com", slot: "2030-01-07T15:00:00.000Z", answers: { q1: "a", q2: "zzz" } }, "America/New_York");
  assert.match(l, /^<b>Tell me you didn't just say that!<\/b>/);
  assert.match(l, /Picked:<\/b> Monday, Jan 7, 10:00 AM EST/);
  assert.match(l, /Answered:<\/b> 1 of 6 questions/);
  assert.match(formatProgress({ event: "left", name: "A", email: "a@b.co" }), /Picked:<\/b> No time yet/);
});
