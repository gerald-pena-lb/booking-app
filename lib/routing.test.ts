import test from "node:test";
import assert from "node:assert/strict";
import { route, pickRoundRobin } from "./routing.ts";

test("3 Y -> alinka", () => {
  const r = route({ who: "y", where: "y", when: "y" });
  assert.deepEqual(r.candidates, ["alinka"]);
});
test("any N -> round robin", () => {
  for (const a of [{ who: "n", where: "y", when: "y" }, { who: "y", where: "y", when: "n" }, { who: "n", where: "n", when: "n" }] as const) {
    assert.deepEqual(route(a).candidates, ["alain", "luis"]);
  }
});
test("unanswered -> round robin", () => {
  assert.equal(route({}).rule, "round-robin");
  assert.equal(route({ who: "y", where: "y" }).rule, "round-robin");
});
test("round robin alternates and skips busy hosts", () => {
  assert.equal(pickRoundRobin(["alain", "luis"], {}), "alain");
  assert.equal(pickRoundRobin(["alain", "luis"], { alain: 1 }), "luis");
  assert.equal(pickRoundRobin(["alain", "luis"], { alain: 1, luis: 1 }), "alain");
  assert.equal(pickRoundRobin(["luis"], { luis: 5 }), "luis");
  assert.equal(pickRoundRobin([], {}), null);
});
