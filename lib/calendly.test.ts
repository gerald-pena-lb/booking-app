import test from "node:test";
import assert from "node:assert/strict";
import { CalendlyError, calendlyConfigFromEnv, createCalendlyScheduler, planFor, type EventType } from "./calendly.ts";
import { SchedulerBusyError, SchedulerConfigError, SlotUnavailableError } from "./scheduler.ts";

const BASE = "https://api.calendly.com";
const RR = `${BASE}/event_types/RR000000`;
const AL = `${BASE}/event_types/AL000000`;
const T1 = "2030-01-07T06:00:00.000Z";
const T2 = "2030-01-07T06:30:00.000Z";
const who = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", timezone: "Asia/Dubai" };
const meta = { title: "t", notes: "PROSPECT: Ada\nSCORE: 9/12", score: 9 };

const rrType: EventType = { uri: RR, name: "Intro call", active: true, pooling_type: "round_robin", locations: [{ kind: "zoom_conference" }], custom_questions: [] };
const alType: EventType = { uri: AL, name: "Strategy call", active: true, pooling_type: null, locations: [{ kind: "google_conference" }], custom_questions: [] };

type Call = { method: string; path: string; headers: Record<string, string>; body: any };
/** Fake Calendly: records every request and answers from the supplied tables. */
function fake(opts: { open?: Record<string, string[]>; types?: Record<string, EventType>; post?: () => Response; hostName?: string | null } = {}) {
  const calls: Call[] = [];
  const open = opts.open ?? { RR000000: [T1, T2], AL000000: [T2] };
  const types = opts.types ?? { RR000000: rrType, AL000000: alType };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  const f = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const call = { method: init.method ?? "GET", path: u.pathname + u.search, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    assert.equal(u.origin, BASE, "only ever talks to the configured host");
    if (u.pathname === "/event_type_available_times") {
      const id = u.searchParams.get("event_type")!.split("/").pop()!;
      return json({ collection: [...open[id].map((t) => ({ status: "available", start_time: t.replace(".000Z", ".000000Z"), invitees_remaining: 1, scheduling_url: "x" })), { status: "unavailable", start_time: "2030-02-01T00:00:00Z", invitees_remaining: 0, scheduling_url: "x" }] });
    }
    if (u.pathname.startsWith("/event_types/")) return json({ resource: types[u.pathname.split("/").pop()!] });
    if (u.pathname === "/invitees") return opts.post?.() ?? json({ resource: { event: `${BASE}/scheduled_events/EV1`, cancel_url: "https://calendly.com/cancel/x", reschedule_url: "https://calendly.com/reschedule/x" } }, 201);
    if (u.pathname === "/scheduled_events/EV1") return opts.hostName === null ? json({ title: "x" }, 500) : json({ resource: { event_memberships: [{ user_name: opts.hostName ?? "Luis", user_email: "luis@lb.com" }] } });
    return json({ title: "Resource Not Found" }, 404);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const make = (f: typeof fetch, extra = {}) => createCalendlyScheduler({ token: "TOKEN", roundRobin: "RR000000", alinka: AL, ...extra }, f);

test("openTimes: asks each event type for a window <= 31 days, keeps only 'available', normalizes times", async () => {
  const { f, calls } = fake();
  const o = await make(f).openTimes(Date.parse("2030-01-01T00:00:00Z"));
  assert.deepEqual(o, { setter: [T1, T2], alinka: [T2] });
  const reqs = calls.filter((c) => c.path.startsWith("/event_type_available_times"));
  assert.equal(reqs.length, 2);
  for (const r of reqs) {
    const q = new URL(BASE + r.path).searchParams;
    assert.ok(Date.parse(q.get("start_time")!) > Date.parse("2030-01-01T00:00:00Z"), "start is in the future");
    assert.ok(Date.parse(q.get("end_time")!) - Date.parse(q.get("start_time")!) <= 31 * 86_400_000);
    assert.equal(r.headers.Authorization, "Bearer TOKEN");
  }
  assert.deepEqual(new Set(reqs.map((r) => new URL(BASE + r.path).searchParams.get("event_type"))), new Set([RR, AL]));
});

test("openTimes is cached briefly (page loads don't hammer the API)", async () => {
  const { f, calls } = fake();
  const s = make(f);
  await s.openTimes(); await s.openTimes();
  assert.equal(calls.filter((c) => c.path.startsWith("/event_type_available_times")).length, 2);
});

test("book on the round robin: no location sent, correct body, host read back from the event", async () => {
  const { f, calls } = fake({ hostName: "Luis" });
  const b = await make(f).book("setter", T1, who, meta);
  const post = calls.find((c) => c.method === "POST")!;
  assert.equal(post.path, "/invitees");
  assert.deepEqual(post.body, {
    event_type: RR,
    start_time: T1,
    invitee: { name: "Ada Lovelace", first_name: "Ada", last_name: "Lovelace", email: "ada@example.com", timezone: "Asia/Dubai" },
  });
  assert.ok(!("location" in post.body), "Calendly says never to send a location for round robin");
  assert.deepEqual(b, { host: "Luis", hostEmail: "luis@lb.com", start: T1, eventId: `${BASE}/scheduled_events/EV1`, cancelUrl: "https://calendly.com/cancel/x", rescheduleUrl: "https://calendly.com/reschedule/x" });
});

test("book on Alinka's solo event type: sends her configured conference location", async () => {
  const { f, calls } = fake({ hostName: "Alinka" });
  await make(f).book("alinka", T2, who, meta);
  assert.deepEqual(calls.find((c) => c.method === "POST")!.body.location, { kind: "google_conference" });
});

test("booking still succeeds if the host lookup fails (we just can't name them)", async () => {
  const { f } = fake({ hostName: null });
  const b = await make(f).book("setter", T1, who, meta);
  assert.equal(b.host, "our team");
  assert.ok(b.eventId);
});

test("a time that isn't open any more -> SlotUnavailable, and nothing is POSTed", async () => {
  const { f, calls } = fake();
  await assert.rejects(make(f).book("alinka", T1, who, meta), SlotUnavailableError); // T1 is round-robin only
  assert.ok(!calls.some((c) => c.method === "POST"));
});

test("Calendly 404 on POST (taken in the meantime) -> SlotUnavailable", async () => {
  const { f } = fake({ post: () => new Response(JSON.stringify({ title: "Resource Not Found", message: "x" }), { status: 404 }) });
  await assert.rejects(make(f).book("setter", T1, who, meta), SlotUnavailableError);
});

test("429 -> SchedulerBusyError; other errors surface as CalendlyError", async () => {
  await assert.rejects(make(fake({ post: () => new Response("{}", { status: 429 }) }).f).book("setter", T1, who, meta), SchedulerBusyError);
  await assert.rejects(make(fake({ post: () => new Response(JSON.stringify({ title: "Invalid Argument", message: "bad" }), { status: 400 }) }).f).book("setter", T1, who, meta), CalendlyError);
});

test("event type setup problems are reported clearly instead of failing at Calendly", async () => {
  const req: EventType = { ...rrType, custom_questions: [{ name: "Company", type: "string", position: 0, enabled: true, required: true }] };
  await assert.rejects(make(fake({ types: { RR000000: req, AL000000: alType } }).f).book("setter", T1, who, meta), (e: Error) => e instanceof SchedulerConfigError && /required question "Company"/.test(e.message));
  const off: EventType = { ...alType, active: false };
  await assert.rejects(make(fake({ types: { RR000000: rrType, AL000000: off } }).f).book("alinka", T2, who, meta), /turned off/);
  const ask: EventType = { ...alType, locations: [{ kind: "outbound_call" }] };
  await assert.rejects(make(fake({ types: { RR000000: rrType, AL000000: ask } }).f).book("alinka", T2, who, meta), /asks the invitee for a location/);
});

test("optional notes question: intake notes travel with the booking; other optional questions are skipped", async () => {
  const typed: EventType = { ...rrType, custom_questions: [
    { name: "Anything else?", type: "string", position: 1, enabled: true, required: false },
    { name: "Intake notes", type: "text", position: 2, enabled: true, required: false },
  ] };
  const { f, calls } = fake({ types: { RR000000: typed, AL000000: alType } });
  await make(f, { notesQuestion: "Intake notes" }).book("setter", T1, who, meta);
  assert.deepEqual(calls.find((c) => c.method === "POST")!.body.questions_and_answers, [{ question: "Intake notes", answer: meta.notes, position: 2 }]);
});

test("planFor: single-line notes question has line breaks flattened and is length-capped", () => {
  const et: EventType = { ...rrType, custom_questions: [{ name: "N", type: "string", position: 0, enabled: true, required: false }] };
  const p = planFor(et, "a\nb\n" + "x".repeat(5000), "N");
  assert.ok(!p.qa[0].answer.includes("\n"));
  assert.equal(p.qa[0].answer.length, 1000);
});

test("event type ids can be given as bare UUIDs or full URIs", async () => {
  const { f, calls } = fake();
  await createCalendlyScheduler({ token: "T", roundRobin: "RR000000", alinka: AL }, f).openTimes();
  const used = calls.map((c) => new URL(BASE + c.path).searchParams.get("event_type")).filter(Boolean);
  assert.deepEqual(new Set(used), new Set([RR, AL]));
});

test("config from env: sandbox without a token, loud error when half set up", () => {
  assert.equal(calendlyConfigFromEnv({}), null);
  assert.throws(() => calendlyConfigFromEnv({ CALENDLY_TOKEN: "x" }), SchedulerConfigError);
  assert.throws(() => calendlyConfigFromEnv({ CALENDLY_TOKEN: "x", CALENDLY_ALINKA_EVENT_TYPE: "a" }), /ROUND_ROBIN/);
  const c = calendlyConfigFromEnv({ CALENDLY_TOKEN: "x", CALENDLY_ROUND_ROBIN_EVENT_TYPE: "r", CALENDLY_ALINKA_EVENT_TYPE: "a", CALENDLY_NOTES_QUESTION: "Notes" });
  assert.deepEqual(c, { token: "x", roundRobin: "r", alinka: "a", notesQuestion: "Notes", base: undefined });
});

test("required phone question: answered with the prospect's phone, and flagged when there is none", async () => {
  const typed: EventType = { ...rrType, custom_questions: [
    { name: "Please share anything that will help prepare for our meeting.", type: "text", position: 0, enabled: true, required: false },
    { name: "Contact Number", type: "phone_number", position: 1, enabled: true, required: true },
  ] };
  const { f, calls } = fake({ types: { RR000000: typed, AL000000: alType } });
  await make(f, { notesQuestion: "Please share anything that will help prepare for our meeting." }).book("setter", T1, { ...who, phone: "+639171234567" }, meta);
  assert.deepEqual(calls.find((c) => c.method === "POST")!.body.questions_and_answers, [
    { question: "Please share anything that will help prepare for our meeting.", answer: meta.notes, position: 0 },
    { question: "Contact Number", answer: "+639171234567", position: 1 },
  ]);
  await assert.rejects(make(fake({ types: { RR000000: typed, AL000000: alType } }).f).book("setter", T1, who, meta), /requires a phone number/);
});

test("routing form submission: name, email and phone are read back by question label", async () => {
  const { fetchRoutingSubmission } = await import("./calendly.ts");
  let seen = "";
  const f = (async (url: string) => {
    seen = url;
    return new Response(JSON.stringify({ resource: { questions_and_answers: [
      { question: "First name", answer: "Ada" }, { question: "Last name", answer: "Lovelace" },
      { question: "Email", answer: "ada@example.com" }, { question: "Phone number", answer: "+1 202-555-0123" },
    ] } }), { status: 200 });
  }) as unknown as typeof fetch;
  const cfg = { token: "T", roundRobin: "r", alinka: "a" };
  assert.deepEqual(await fetchRoutingSubmission(cfg, "0a1b2c3d-1111-2222-3333-444455556666", f), { first: "Ada", last: "Lovelace", email: "ada@example.com", phone: "+1 202-555-0123" });
  assert.equal(seen, `${BASE}/routing_form_submissions/0a1b2c3d-1111-2222-3333-444455556666`);
  assert.equal(await fetchRoutingSubmission(cfg, "../users/me", f), null, "rejects anything that isn't a uuid");
});
