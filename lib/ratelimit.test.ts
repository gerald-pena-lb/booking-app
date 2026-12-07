import test from "node:test";
import assert from "node:assert/strict";
import { clientKey, createLimiter } from "./ratelimit.ts";

test("allows up to max in the window, then blocks", () => {
  const l = createLimiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => l.hit("a", 0)), [true, true, true, false]);
});
test("keys are independent", () => {
  const l = createLimiter(1, 1000);
  assert.equal(l.hit("a", 0), true);
  assert.equal(l.hit("b", 0), true);
  assert.equal(l.hit("a", 1), false);
});
test("window slides: old hits expire", () => {
  const l = createLimiter(2, 1000);
  l.hit("a", 0); l.hit("a", 500);
  assert.equal(l.hit("a", 900), false);
  assert.equal(l.hit("a", 1001), true); // the hit at 0 has expired
  assert.equal(l.hit("a", 1002), false);
});
test("blocked requests aren't counted against the caller", () => {
  const l = createLimiter(1, 1000);
  l.hit("a", 0);
  for (let i = 1; i < 50; i++) l.hit("a", i);
  assert.equal(l.hit("a", 1001), true);
});
test("clientKey takes the first forwarded IP", () => {
  assert.equal(clientKey(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } })), "1.2.3.4");
  assert.equal(clientKey(new Request("http://x")), "unknown");
});
