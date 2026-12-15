import test from "node:test";
import assert from "node:assert/strict";
import { formatAlert, sendTelegram } from "./telegram.ts";
import type { Decision } from "./routing.ts";

const d: Decision = { route: "alinka", complete: true, score: 10, primary: "book", secondary: null, reason: "Score 10, founder, budget fits", redFlags: [], keyQuote: "I want 50 <talks> a year" } as Decision;
const base = { kind: "booked" as const, name: "Ada Lovelace", email: "ada@example.com", phone: "+15551234567", timezone: "Asia/Dubai", answers: { q1: "a" }, decision: d, pool: "alinka" as const, start: "2030-01-07T15:00:00.000Z", host: "Alinka Rutkowska", rescheduleUrl: "https://calendly.com/r/x", cancelUrl: "https://calendly.com/c/x" };

test("formatAlert: booking details, both time zones, escaped text, links", () => {
  const t = formatAlert(base, "America/New_York");
  assert.match(t, /Booked: Alinka/);
  assert.match(t, /Ada Lovelace/);
  assert.match(t, /ada@example\.com · \+15551234567/);
  assert.match(t, /Mon, Jan 7, 10:00 AM EST/);
  assert.match(t, /Prospect's time: Mon, Jan 7, 7:00 PM GMT\+4/);
  assert.match(t, /&lt;talks&gt;/);
  assert.match(t, /href="https:\/\/calendly\.com\/c\/x">Cancel/);
});

test("formatAlert: flags a strong fit who kept the setter time, and nurture leads", () => {
  const kept = formatAlert({ ...base, pool: "setter", host: "Luis", decision: { ...d, route: "setter", reason: "x; offered Alinka's calendar and kept the setter time. Send on" } });
  assert.match(kept, /Setter \(Luis\)/);
  assert.match(kept, /Hand on to Alinka/);
  const n = formatAlert({ ...base, kind: "nurture", pool: undefined, start: undefined, decision: { ...d, route: "nurture" } });
  assert.match(n, /Not booked: nurture lead/);
  assert.doesNotMatch(n, /🕑/);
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
  assert.match(s, /Booker T/);
  assert.match(s, /New prospect from the routing form/);
  const l = formatProgress({ event: "left", name: "Ada Lovelace", email: "ada@example.com", slot: "2030-01-07T15:00:00.000Z", answers: { q1: "a", q2: "zzz" } }, "America/New_York");
  assert.match(l, /Left without booking/);
  assert.match(l, /Picked: Mon, Jan 7, 10:00 AM EST \(not booked\)/);
  assert.match(l, /Answered 1 of 6 questions:/);
  assert.match(formatProgress({ event: "left", name: "A", email: "a@b.co" }), /Hadn't picked a time yet\.\nAnswered 0 of 6 questions\./);
});
