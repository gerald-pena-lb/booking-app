import test from "node:test";
import assert from "node:assert/strict";
import { route, pickRoundRobin, clean } from "./routing.ts";

const ready = { goal: "book", stage: "stalled", obstacle: "time", tried: "pro", cost: "revenue", timeline: "now", decision: "fast" };

test("finished + high score + budget signal -> Alinka", () => {
  const r = route(ready);
  assert.equal(r.rule, "ready");
  assert.deepEqual(r.candidates, ["alinka"]);
  assert.equal(r.service, "book");
});
test("service follows the goal", () => {
  assert.equal(route({ ...ready, goal: "ghost" }).service, "book");
  assert.equal(route({ ...ready, goal: "brand" }).service, "brand");
  assert.equal(route({ ...ready, goal: "writing" }).service, "brand");
});
test("just exploring -> round robin", () => {
  assert.equal(route({ ...ready, timeline: "explore" }).rule, "round-robin");
});
test("low budget signal -> round robin even if otherwise keen", () => {
  const r = route({ ...ready, tried: "nothing", decision: "lean" });
  assert.equal(r.rule, "round-robin");
  assert.match(r.reason, /budget/);
});
test("low overall score -> round robin", () => {
  const r = route({ goal: "book", stage: "idea", obstacle: "priority", tried: "pro", cost: "little", timeline: "year", decision: "fast" });
  assert.equal(r.rule, "round-robin");
});
test("did not finish -> round robin, even with great answers so far", () => {
  const { decision: _d, ...partial } = ready;
  const r = route(partial);
  assert.equal(r.rule, "round-robin");
  assert.equal(r.complete, false);
  assert.equal(route({}).service, "discovery");
});
test("clean() drops invalid input", () => {
  assert.deepEqual(clean({ goal: "book", stage: "nope", zzz: "x" }), { goal: "book" });
  assert.deepEqual(clean(null), {});
});
test("round robin alternates and skips busy hosts", () => {
  assert.equal(pickRoundRobin(["alain", "luis"], {}), "alain");
  assert.equal(pickRoundRobin(["alain", "luis"], { alain: 1 }), "luis");
  assert.equal(pickRoundRobin(["luis"], { luis: 5 }), "luis");
  assert.equal(pickRoundRobin([], {}), null);
});
