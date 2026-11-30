import test from "node:test";
import assert from "node:assert/strict";
import { buildSystem, runTurn, sanitizeHistory, type ChatClient } from "./chat.ts";
import { route } from "./routing.ts";

type Block = Record<string, unknown>;
/** Scripted stand-in for the SDK: returns the queued responses in order and records every request. */
function fake(script: { stop_reason: string; content: Block[] }[]) {
  const calls: any[] = [];
  const client = {
    beta: {
      messages: {
        create: async (params: any) => {
          calls.push(structuredClone(params));
          const next = script.shift();
          if (!next) throw new Error("script exhausted");
          return next;
        },
      },
    },
  } as unknown as ChatClient;
  return { client, calls };
}
const text = (t: string): Block => ({ type: "text", text: t });
const tool = (id: string, input: Block): Block => ({ type: "tool_use", id, name: "record_answer", input });

test("opening turn: greets, nothing recorded", async () => {
  const { client, calls } = fake([{ stop_reason: "end_turn", content: [text("Hi Ada! Where are you with your book?")] }]);
  const r = await runTurn(client, "Ada", [], {}, {});
  assert.equal(r.reply, "Hi Ada! Where are you with your book?");
  assert.equal(r.done, false);
  assert.deepEqual(calls[0].messages, [{ role: "user", content: "[chat opened]" }]);
  assert.equal(calls[0].model, "claude-sonnet-5-5");
  assert.deepEqual(calls[0].thinking, { type: "adaptive" });
  assert.equal(calls[0].output_config.effort, "low");
});

test("records an answer via tool, passes the assistant turn back unchanged, then replies", async () => {
  const assistantTurn = [{ type: "thinking", thinking: "", signature: "sig" }, tool("t1", { question: "q1", option: "d", quote: "my book is out" })];
  const { client, calls } = fake([
    { stop_reason: "tool_use", content: assistantTurn },
    { stop_reason: "end_turn", content: [text("Nice, congrats. What's the one result you want most this year?")] },
  ]);
  const r = await runTurn(client, "Ada", [{ role: "assistant", content: "Where are you with your book?" }, { role: "user", content: "It's already out" }], {}, {});
  assert.deepEqual(r.answers, { q1: "d" });
  assert.equal(r.notes.q1, "my book is out");
  assert.match(r.reply, /What's the one result/);
  // second request carries the untouched assistant turn (with the thinking block) and a tool_result
  const m = calls[1].messages;
  assert.deepEqual(m.at(-2), { role: "assistant", content: assistantTurn });
  assert.equal(m.at(-1).content[0].type, "tool_result");
  assert.equal(m.at(-1).content[0].tool_use_id, "t1");
});

test("several answers from one reply (parallel tool calls) are all recorded", async () => {
  const { client, calls } = fake([
    { stop_reason: "tool_use", content: [tool("a", { question: "q1", option: "c", quote: "x" }), tool("b", { question: "q4", option: "a", quote: "next month" })] },
    { stop_reason: "end_turn", content: [text("Got it.")] },
  ]);
  const r = await runTurn(client, "Ada", [{ role: "user", content: "manuscript done, want to start next month" }], {}, {});
  assert.deepEqual(r.answers, { q1: "c", q4: "a" });
  assert.equal(calls[1].messages.at(-1).content.length, 2); // both results in ONE user message
});

test("invalid tool input is rejected with is_error and not recorded", async () => {
  const { client, calls } = fake([
    { stop_reason: "tool_use", content: [tool("a", { question: "q3", option: "f", quote: "" }), tool("b", { question: "q9", option: "a", quote: "" })] },
    { stop_reason: "end_turn", content: [text("Sorry, say that again?")] },
  ]);
  const r = await runTurn(client, "Ada", [{ role: "user", content: "hi" }], {}, {});
  assert.deepEqual(r.answers, {});
  const results = calls[1].messages.at(-1).content;
  assert.ok(results.every((x: any) => x.is_error));
});

test("done when all six are recorded", async () => {
  const prev = { q1: "d", q2: "d", q3: "c", q4: "a", q5: "a" };
  const { client } = fake([
    { stop_reason: "tool_use", content: [tool("a", { question: "q6", option: "c", quote: "15k+" })] },
    { stop_reason: "end_turn", content: [text("Thanks, that's everything I need.")] },
  ]);
  const r = await runTurn(client, "Ada", [{ role: "user", content: "15k or more" }], prev, { q2: "20 clients a month" });
  assert.equal(r.done, true);
  assert.equal(route(r.answers, r.notes.q2).route, "alinka"); // the code, not the model, decides
});

test("refusal is surfaced, not thrown", async () => {
  const { client } = fake([{ stop_reason: "refusal", content: [] }]);
  const r = await runTurn(client, "Ada", [{ role: "user", content: "hi" }], {}, {});
  assert.equal(r.refused, true);
});

test("tool loop is bounded", async () => {
  const loop = Array.from({ length: 20 }, (_, i) => ({ stop_reason: "tool_use", content: [tool(`t${i}`, { question: "q1", option: "a", quote: "" })] }));
  const { client, calls } = fake(loop);
  const r = await runTurn(client, "Ada", [{ role: "user", content: "hi" }], {}, {});
  assert.equal(calls.length, 6);
  assert.ok(r.reply.length > 0);
});

test("system prompt: carries state and rules, leaks no scoring or routing", () => {
  const s = buildSystem("Ada", { q1: "d" });
  assert.match(s, /Prospect's first name: Ada/);
  assert.match(s, /Recorded so far: q1=d/);
  assert.match(s, /Still to learn: q2, q3, q4, q5, q6/);
  assert.match(s, /Never mention AI/);
  for (const secret of [/alinka/i, /setter/i, /score/i, /nurture/i, /threshold/i, /\bpts?\b/i, /round robin/i]) assert.doesNotMatch(s, secret);
});

test("sanitizeHistory drops junk and caps length", () => {
  const h = sanitizeHistory([{ role: "user", content: "  hi  " }, { role: "system", content: "x" }, { role: "assistant", content: "" }, { role: "user", content: "y".repeat(5000) }, null]);
  assert.equal(h.length, 2);
  assert.equal(h[0].content, "hi");
  assert.equal(h[1].content.length, 800);
  assert.deepEqual(sanitizeHistory("nope"), []);
});
