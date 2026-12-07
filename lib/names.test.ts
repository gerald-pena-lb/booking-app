import test from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, parsePhone } from "./names.ts";

test("normalizePhone keeps international numbers and rejects local ones", () => {
  assert.equal(normalizePhone("+1 (555) 123-4567"), "+15551234567");
  assert.equal(normalizePhone("0063 917 123 4567"), "+639171234567");
  assert.equal(normalizePhone("555 123 4567"), "");
  assert.equal(normalizePhone("+12"), "");
});

test("parsePhone reads common query params", () => {
  const q = new URLSearchParams("invitee_phone=%2B44%2020%207946%200958");
  assert.equal(parsePhone((k) => q.get(k)), "+442079460958");
});
