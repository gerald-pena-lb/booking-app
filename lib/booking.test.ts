import test from "node:test";
import assert from "node:assert/strict";
import { availability, handleBooking, nextSetter } from "./booking.ts";
import type { CalEvent, CalendarProvider } from "./calendar.ts";
import { HOSTS, type HostId } from "./config.ts";

const MIN = 60_000;
/** Fresh in-memory calendar per test. */
function cal(busy: [HostId, number][] = []) {
  const events: CalEvent[] = [];
  let seq = 0;
  const add = (host: HostId, start: number) => events.push({ id: `seed_${seq++}`, host, start, end: start + 30 * MIN, title: "busy" });
  busy.forEach(([h, s]) => add(h, s));
  const c: CalendarProvider = {
    isFree: async (host, start, end) => !events.some((e) => e.host === host && e.start < end && e.end > start),
    createEvent: async (e) => { const ev = { ...e, id: `evt_${seq++}`, createdAt: seq }; events.push(ev); return ev; },
    listEvents: async () => [...events],
  };
  return { c, events };
}
const hot = { q1: "d", q2: "d", q3: "c", q4: "a", q5: "a", q6: "c" };
const warm = { q1: "b", q2: "a", q3: "b", q4: "b", q5: "b", q6: "b" }; // 8 pts -> setter
const base = { firstName: "Ada", lastName: "L", detail: "20 clients a month" };
// No numbers in the goal -> Q2 scores 1, so `warm` totals 8 and goes to a setter.
const vague = { ...base, detail: "more visibility" };
// A weekday far enough out that nothing is seeded, at 10:00 Dubai.
const T = Date.UTC(2027, 5, 7, 6, 0);
const now = Date.UTC(2027, 5, 1);

test("ready + Alinka free at the chosen time -> Alinka, as before", async () => {
  const { c } = cal();
  const r = await handleBooking(c, { ...base, answers: hot, slot: T }, now);
  assert.equal(r.kind, "booked");
  assert.equal(r.kind === "booked" && r.host, "Alinka");
});

test("ready + time only on the round robin calendar -> NOTHING booked, offer made", async () => {
  const { c, events } = cal([["alinka", T]]);
  const r = await handleBooking(c, { ...base, answers: hot, slot: T }, now);
  assert.equal(r.kind, "offer");
  if (r.kind !== "offer") return;
  assert.equal(r.setter, "Alain");
  assert.equal(r.originalSlot, new Date(T).toISOString());
  assert.ok(r.alinkaSlots.length > 0);
  assert.ok(!r.alinkaSlots.includes(new Date(T).toISOString()), "offers only times Alinka is actually free");
  assert.equal(events.filter((e) => !e.id.startsWith("seed_")).length, 0, "no event created yet");
});

test("offer -> they pick an Alinka time -> Alinka booked, setter slot never taken", async () => {
  const { c, events } = cal([["alinka", T]]);
  const offer = await handleBooking(c, { ...base, answers: hot, slot: T }, now);
  assert.equal(offer.kind, "offer");
  const alinkaTime = offer.kind === "offer" ? Date.parse(offer.alinkaSlots[0]) : 0;
  const r = await handleBooking(c, { ...base, answers: hot, slot: alinkaTime, choice: "alinka" }, now);
  assert.equal(r.kind, "booked");
  assert.equal(r.kind === "booked" && r.host, "Alinka");
  const made = events.filter((e) => !e.id.startsWith("seed_"));
  assert.equal(made.length, 1);
  assert.equal(made[0].host, "alinka");
  assert.match(made[0].notes ?? "", /took the offer/);
});

test("offer -> they keep the original time -> setter booked there, flagged to send on to Alinka", async () => {
  const { c, events } = cal([["alinka", T]]);
  const r = await handleBooking(c, { ...base, answers: hot, slot: T, choice: "keep" }, now);
  assert.equal(r.kind, "booked");
  assert.equal(r.kind === "booked" && r.host, "Alain");
  assert.match(r.kind === "booked" ? r.message : "", /short call with our team/);
  const made = events.filter((e) => !e.id.startsWith("seed_"));
  assert.equal(made[0].start, T);
  assert.equal(made[0].routedBy, "setter");
  assert.match(made[0].notes ?? "", /Send on to Alinka/);
  assert.match(made[0].notes ?? "", /ROUTE: SETTER: Alain/);
});

test("'alinka' choice is refused for a prospect who isn't Alinka-ready (can't be forged)", async () => {
  const { c } = cal();
  const r = await handleBooking(c, { ...vague, answers: warm, slot: T, choice: "alinka" }, now);
  assert.equal(r.kind, "error");
});

test("setter route + time only open on Alinka's calendar -> asked to pick a setter time, nothing booked", async () => {
  const { c, events } = cal([["alain", T], ["luis", T]]);
  const r = await handleBooking(c, { ...vague, answers: warm, slot: T }, now);
  assert.equal(r.kind, "reschedule");
  assert.equal(r.kind === "reschedule" && r.pool, "setter");
  assert.equal(events.filter((e) => !e.id.startsWith("seed_")).length, 0);
});

test("setter route works as before, alternating Alain / Luis", async () => {
  const { c } = cal();
  const a = await handleBooking(c, { ...vague, answers: warm, slot: T }, now);
  const b = await handleBooking(c, { ...vague, answers: warm, slot: T }, now);
  assert.deepEqual([a, b].map((x) => x.kind === "booked" && x.host), ["Alain", "Luis"]);
});

test("ready, but neither calendar is free at the chosen time -> pick another Alinka time", async () => {
  const { c } = cal([["alinka", T], ["alain", T], ["luis", T]]);
  const r = await handleBooking(c, { ...base, answers: hot, slot: T }, now);
  assert.equal(r.kind, "reschedule");
  assert.equal(r.kind === "reschedule" && r.pool, "alinka");
});

test("ready, Alinka has no times at all -> don't dead-end: book the setter and flag it", async () => {
  const { c } = cal([["alinka", T]]);
  // block Alinka everywhere in the window
  const orig = c.isFree;
  c.isFree = async (h, s, e) => (h === "alinka" ? false : orig(h, s, e));
  const r = await handleBooking(c, { ...base, answers: hot, slot: T }, now);
  assert.equal(r.kind, "booked");
  assert.match(r.kind === "booked" ? r.output : "", /no open times/);
});

test("nurture books nothing", async () => {
  const { c } = cal();
  const r = await handleBooking(c, { ...base, answers: { q1: "a", q2: "a", q3: "a", q4: "d", q5: "a", q6: "a" } }, now);
  assert.equal(r.kind, "nurture");
});

test("availability: union of both calendars, with a flag for each", async () => {
  const { c } = cal([["alinka", T], ["alain", T + 30 * MIN], ["luis", T + 30 * MIN]]);
  const a = await availability(c, now);
  const at = (t: number) => a.find((x) => x.t === new Date(t).toISOString());
  assert.deepEqual(at(T), { t: new Date(T).toISOString(), alinka: false, setter: true });
  assert.deepEqual(at(T + 30 * MIN), { t: new Date(T + 30 * MIN).toISOString(), alinka: true, setter: false });
  assert.deepEqual(at(T + 60 * MIN)?.alinka, true);
  assert.ok(Object.keys(HOSTS).length === 3);
  assert.equal(await nextSetter(c, T, T + 30 * MIN), "alain");
});
