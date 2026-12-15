import test from "node:test";
import assert from "node:assert/strict";
import { bookings, formActivity } from "./booker.ts";

const ctx = { org: "https://api.calendly.com/organizations/O", form: "https://api.calendly.com/routing_forms/F" };
const NOW = Date.parse("2030-01-10T12:00:00Z");

test("formActivity: recent submissions with booked / NOT BOOKED", async () => {
  const get = (async (path: string) => {
    if (path.startsWith("/routing_form_submissions")) return { collection: [
      { created_at: "2030-01-10T10:00:00Z", questions_and_answers: [{ question: "First name", answer: "Ada" }, { question: "Last name", answer: "L" }, { question: "Email", answer: "ada@x.com" }, { question: "Phone number", answer: "+1 555" }] },
      { created_at: "2030-01-09T10:00:00Z", questions_and_answers: [{ question: "First name", answer: "Bo" }, { question: "Email", answer: "bo@x.com" }] },
      { created_at: "2029-12-01T10:00:00Z", questions_and_answers: [{ question: "First name", answer: "Old" }] },
    ] };
    if (path.includes("invitee_email=ada%40x.com")) return { collection: [{ uri: "e", name: "Book Consult Discovery", start_time: "2030-01-12T15:00:00Z", status: "active", event_memberships: [{ user_name: "Luis" }] }] };
    return { collection: [] };
  }) as any;
  const out = await formActivity(get, ctx, 7, "America/New_York", NOW);
  assert.equal(out.length, 2);
  assert.equal(out[0].name, "Ada L");
  assert.match(String(out[0].booked), /Book Consult Discovery with Luis on Sat, Jan 12, 10:00 AM/);
  assert.equal(out[1].booked, "NOT BOOKED");
});

test("bookings: only the routing event types, with invitee", async () => {
  const get = (async (path: string) => {
    if (path.startsWith("/scheduled_events?")) return { collection: [
      { uri: "https://api.calendly.com/scheduled_events/E1", name: "Author Interview with Alinka", start_time: "2030-01-11T16:00:00Z", status: "active", event_type: "https://api.calendly.com/event_types/AL", event_memberships: [{ user_name: "Alinka" }] },
      { uri: "https://api.calendly.com/scheduled_events/E2", name: "Other", start_time: "2030-01-11T17:00:00Z", status: "active", event_type: "https://api.calendly.com/event_types/ZZ" },
    ] };
    if (path.endsWith("/invitees?count=1")) return { collection: [{ name: "Ada", email: "ada@x.com" }] };
    throw new Error("unexpected " + path);
  }) as any;
  const out = await bookings(get, ctx, "2030-01-11", "2030-01-11", "America/New_York", ["https://api.calendly.com/event_types/AL", "RR"]);
  assert.deepEqual(out, [{ when: "Fri, Jan 11, 11:00 AM", event: "Author Interview with Alinka", host: "Alinka", invitee: "Ada <ada@x.com>" }]);
});

test("isForMe: in groups, only messages for this bot", async () => {
  const { isForMe } = await import("./telegram-bot.ts");
  const g = (text: string, reply?: string) => ({ text, chat: { type: "supergroup" }, reply_to_message: reply ? { from: { username: reply } } : undefined });
  assert.equal(isForMe(g("@foxxy_lb_bot report for today"), "bookert_bot"), false);
  assert.equal(isForMe(g("@BookerT_bot report for today"), "bookert_bot"), true);
  assert.equal(isForMe(g("and this week?", "BookerT_bot"), "bookert_bot"), true);
  assert.equal(isForMe(g("and this week?", "foxxy_lb_bot"), "bookert_bot"), false);
  assert.equal(isForMe(g("/chatid"), "bookert_bot"), true);
  assert.equal(isForMe(g("/chatid@foxxy_lb_bot"), "bookert_bot"), false);
  assert.equal(isForMe(g("hello team"), "bookert_bot"), false);
  assert.equal(isForMe({ text: "hi", chat: { type: "private" } }, "bookert_bot"), true);
});
