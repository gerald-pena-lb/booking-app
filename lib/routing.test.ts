import test from "node:test";
import assert from "node:assert/strict";
import { route, pickSetter, clean, matchService, outputBlock } from "./routing.ts";

const hot = { q1: "d", q2: "d", q3: "c", q4: "a", q5: "a", q6: "c" };

test("all four rules pass -> Alinka, score 12", () => {
  const r = route(hot, "20 new clients");
  assert.equal(r.route, "alinka");
  assert.equal(r.score, 12);
  assert.equal(r.primary, "conversion");
});
test("each Alinka rule failing sends to setter", () => {
  assert.equal(route({ ...hot, q5: "c" }, "20 clients").route, "setter"); // decision maker
  assert.equal(route({ ...hot, q4: "c" }, "20 clients").route, "setter"); // timeline
  assert.equal(route({ ...hot, q6: "a" }, "20 clients").route, "setter"); // budget low
  assert.equal(route({ ...hot, q6: "d" }, "20 clients").route, "setter"); // "need options" is not b/c
  // score < 9 though q4/q5/q6 pass: q1=a(0) q2 vague(1) q3=b(1) q4=a(2) q5=a(2) q6=b(1) = 7
  const low = route({ q1: "a", q2: "a", q3: "b", q4: "a", q5: "a", q6: "b" });
  assert.equal(low.route, "setter");
  assert.match(low.reason, /score 7/);
});
test("vague goal = 1 pt, measurable = 2 pts", () => {
  assert.equal(route(hot, "").score, 11);
  assert.equal(route(hot, "more clients").score, 11);
  assert.equal(route(hot, "5 clients a month").score, 12);
  assert.equal(route({ ...hot, q2: "f" }, "5 clients").score, 10);
});
test("score 9 exactly passes, 8 does not", () => {
  // q1=c(2) q2 vague(1) q3=c(2) q4=b(2) q5=b(2) q6=b(1) = 10; drop q6->? use q1=b(1),q3=b(1): 1+1+1+2+2+1=8
  assert.equal(route({ q1: "b", q2: "a", q3: "b", q4: "b", q5: "b", q6: "b" }).route, "setter");
  assert.equal(route({ q1: "c", q2: "a", q3: "b", q4: "b", q5: "b", q6: "b" }).route, "alinka"); // 2+1+1+2+2+1 = 9
});
test("unfinished or unclear -> setter", () => {
  const { q6: _x, ...partial } = hot;
  assert.equal(route(partial, "20 clients").route, "setter");
  assert.equal(route({ ...hot, q2: "f" }).route, "setter");
  assert.equal(route({ ...hot, q3: "a" }, "20 clients").route, "setter"); // no business but wants clients: contradictory
});
test("nurture: Q3=a, Q6=a, Q4=d", () => {
  assert.equal(route({ q1: "a", q2: "a", q3: "a", q4: "d", q5: "a", q6: "a" }).route, "nurture");
  assert.equal(route({ q1: "a", q2: "a", q3: "a", q4: "c", q5: "a", q6: "a" }).route, "setter");
});
test("service matching follows the spec order", () => {
  assert.deepEqual(matchService({ q1: "a", q2: "a" }), { primary: "book", secondary: null });
  assert.equal(matchService({ q1: "d", q2: "b" }).primary, "content");
  assert.equal(matchService({ q1: "b", q2: "c" }).primary, "speaking");
  assert.equal(matchService({ q1: "d", q2: "d", q3: "b" }).primary, "conversion");
  assert.equal(matchService({ q1: "d", q2: "e", q3: "c", q6: "c" }).primary, "full");
  assert.deepEqual(matchService({ q1: "c", q2: "d" }), { primary: "book", secondary: "conversion" });
  assert.equal(matchService({}).primary, "tbd");
});
test("clean() drops invalid input", () => {
  assert.deepEqual(clean({ q1: "a", q2: "zzz", nope: "a" }), { q1: "a" });
  assert.deepEqual(clean(null), {});
});
test("setter round robin: alternate, skip busy, null if both busy", () => {
  assert.equal(pickSetter(["alain", "luis"], null), "alain");
  assert.equal(pickSetter(["alain", "luis"], "alain"), "luis");
  assert.equal(pickSetter(["alain", "luis"], "luis"), "alain");
  assert.equal(pickSetter(["alain"], "alain"), "alain"); // other one busy
  assert.equal(pickSetter([], "alain"), null);
});
test("output block format", () => {
  const out = outputBlock("Ada L", hot, route(hot, "20 clients"));
  assert.match(out, /^PROSPECT: Ada L\nANSWERS: Q1 d \| Q2 d/);
  assert.match(out, /SCORE: 12\/12/);
  assert.match(out, /ROUTE: DIRECT TO ALINKA/);
});
