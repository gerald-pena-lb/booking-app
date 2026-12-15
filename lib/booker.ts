/**
 * Booker T: Gerald's Telegram assistant for the routing form funnel.
 * Answers questions like "who filled the form today?" or "did Jane book?" from Calendly data
 * (routing form submissions + scheduled events). Read only: it never books, cancels or messages prospects.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { CalendlyConfig } from "./calendly.ts";

export const BOOKER_MODEL = "claude-sonnet-5-5";
const MAX_LOOPS = 5;

type Get = <T>(path: string) => Promise<T>;

export function calendlyGet(cfg: CalendlyConfig, fetchImpl: typeof fetch = fetch): Get {
  const base = (cfg.base ?? "https://api.calendly.com").replace(/\/$/, "");
  return async <T>(path: string) => {
    const u = /^https?:\/\//.test(path) ? new URL(path) : new URL(base + path);
    const res = await fetchImpl(base + u.pathname + u.search, { headers: { Authorization: `Bearer ${cfg.token}` } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Calendly ${res.status}: ${(json as { message?: string }).message ?? res.statusText}`);
    return json as T;
  };
}

type Ctx = { org: string; form: string };
let ctxCache: Ctx | null = null;

/** Finds the organization and the routing form. Env vars win; otherwise asks Calendly. */
export async function discover(get: Get, env: Record<string, string | undefined> = process.env): Promise<Ctx> {
  if (ctxCache) return ctxCache;
  let org = env.CALENDLY_ORGANIZATION ?? "";
  if (!org) org = (await get<{ resource: { current_organization: string } }>("/users/me")).resource.current_organization;
  let form = env.CALENDLY_ROUTING_FORM ?? "";
  if (!form) {
    const want = (env.CALENDLY_ROUTING_FORM_NAME ?? "Setter").toLowerCase();
    const { collection } = await get<{ collection: { uri: string; name: string }[] }>(`/routing_forms?${new URLSearchParams({ organization: org, count: "100" })}`);
    form = (collection.find((f) => f.name.toLowerCase() === want) ?? collection[0])?.uri ?? "";
  }
  if (!form) throw new Error("No routing form found");
  ctxCache = { org, form };
  return ctxCache;
}

type QA = { question?: string; answer?: string | null };
type Submission = { created_at: string; questions_and_answers?: QA[] };
type Event = { uri: string; name: string; start_time: string; status: string; event_type?: string; event_memberships?: { user_name?: string }[] };

function contact(qas: QA[] = []) {
  const out = { name: "", email: "", phone: "" };
  let first = "", last = "";
  for (const qa of qas) {
    const q = (qa.question ?? "").toLowerCase();
    const a = String(qa.answer ?? "").trim();
    if (!a) continue;
    if (/first/.test(q)) first ||= a;
    else if (/last|surname/.test(q)) last ||= a;
    else if (/e-?mail/.test(q)) out.email ||= a;
    else if (/phone|mobile|contact number/.test(q)) out.phone ||= a;
    else if (/name/.test(q)) out.name ||= a;
  }
  out.name ||= `${first} ${last}`.trim();
  return out;
}

const fmt = (iso: string, tz: string) => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  } catch { return iso; }
};

/** Routing form submissions in the last `days`, each with whether that email has a booking. */
export async function formActivity(get: Get, ctx: Ctx, days: number, tz: string, now = Date.now()) {
  const since = now - Math.min(Math.max(days, 1), 30) * 86_400_000;
  const { collection } = await get<{ collection: Submission[] }>(`/routing_form_submissions?${new URLSearchParams({ form: ctx.form, count: "100", sort: "created_at:desc" })}`);
  const recent = collection.filter((s) => Date.parse(s.created_at) >= since).slice(0, 30);
  return Promise.all(recent.map(async (s) => {
    const c = contact(s.questions_and_answers);
    let bookings: string[] = [];
    if (c.email) {
      try {
        const ev = await get<{ collection: Event[] }>(`/scheduled_events?${new URLSearchParams({ organization: ctx.org, invitee_email: c.email, count: "10", sort: "start_time:desc" })}`);
        bookings = ev.collection
          .filter((e) => Date.parse(e.start_time) >= since - 86_400_000)
          .map((e) => `${e.name} with ${e.event_memberships?.[0]?.user_name ?? "?"} on ${fmt(e.start_time, tz)}${e.status === "canceled" ? " (CANCELED)" : ""}`);
      } catch { bookings = ["(couldn't check)"]; }
    }
    return { submitted: fmt(s.created_at, tz), ...c, booked: bookings.length ? bookings : "NOT BOOKED" };
  }));
}

/** Active bookings between two dates (YYYY-MM-DD, in `tz`'s calendar days, approximated in UTC). */
export async function bookings(get: Get, ctx: Ctx, from: string, to: string, tz: string, eventTypes: string[]) {
  const min = new Date(`${from}T00:00:00Z`).getTime() - 14 * 3_600_000;
  const max = new Date(`${to}T23:59:59Z`).getTime() + 14 * 3_600_000;
  if (Number.isNaN(min) || Number.isNaN(max)) throw new Error("Dates must be YYYY-MM-DD");
  const q = new URLSearchParams({ organization: ctx.org, min_start_time: new Date(min).toISOString(), max_start_time: new Date(max).toISOString(), status: "active", count: "100", sort: "start_time:asc" });
  const { collection } = await get<{ collection: Event[] }>(`/scheduled_events?${q}`);
  const ours = collection.filter((e) => !eventTypes.length || eventTypes.some((t) => e.event_type?.endsWith(t.split("/").pop()!))).slice(0, 40);
  return Promise.all(ours.map(async (e) => {
    let invitee = "";
    try {
      const inv = await get<{ collection: { name: string; email: string }[] }>(`${e.uri}/invitees?count=1`);
      invitee = inv.collection[0] ? `${inv.collection[0].name} <${inv.collection[0].email}>` : "";
    } catch { /* name only */ }
    return { when: fmt(e.start_time, tz), event: e.name, host: e.event_memberships?.[0]?.user_name ?? "?", invitee };
  }));
}

const TOOLS = [
  {
    name: "form_activity",
    description: "People who submitted the routing form in the last N days (newest first), with name, email, phone, when they submitted, and whether they have a booking (or NOT BOOKED).",
    input_schema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 30 } }, required: ["days"] },
  },
  {
    name: "bookings",
    description: "Active bookings on the routing calendars (setter round robin and Alinka) between two dates, with time, event, host and invitee.",
    input_schema: { type: "object", properties: { from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" } }, required: ["from", "to"] },
  },
];

export type BookerClient = Pick<Anthropic, "beta">;
export type BookerTurn = { role: "user" | "assistant"; content: string };

export async function askBooker(client: BookerClient, get: Get, history: BookerTurn[], env: Record<string, string | undefined> = process.env, now = Date.now()): Promise<string> {
  const tz = env.NOTIFY_TIMEZONE || "America/New_York";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "long" }).format(new Date(now));
  const eventTypes = [env.CALENDLY_ROUND_ROBIN_EVENT_TYPE, env.CALENDLY_ALINKA_EVENT_TYPE].filter(Boolean) as string[];
  const system = `You are Booker T, Gerald's booking hype man for the Leaders Brands routing form and booking app. You chat with Gerald on Telegram.
Your job: tell him who filled the routing form, who booked and who didn't, and what's booked with Alinka or the setters (Alain, Luis).
Today is ${today}. Show times in ${tz}.

Voice:
- Streetwise Houston cadence: confident, loyal, direct. Call him "boss", "player" or "champ".
- Hype the wins like a main-event championship: big energy, punchy rhythm, quick ad-libs ("Ohhh yeah!", "Look at that right there!", "We makin' moves!", "Let me tell you somethin'!").
- Catchphrases, used naturally and not in every message:
  • "Shucky ducky quack quack!" for a great new booking or when the numbers look good.
  • "Tell me you didn't just say that!" for last-minute bookings, schedule conflicts, cancellations, or someone who didn't book.
  • When reporting several bookings, repeat the count three times: "Three bookings! Three bookings! Three bookings!"
  • "Can you dig it, sucka?!" as the sign-off after laying out the schedule.
- Quiet day or bad news: keep the swagger but be straight about it.

Format (clarity first, the boss scans this in two seconds):
- At most a 1 to 2 sentence hype intro, then the facts, then a 1 sentence sign-off.
- Facts go in a clean list, one person per block, e.g.
  • Client: Jane Doe
  • Date: Friday, Dec 18
  • Time: 2:00 PM EST
  • With: Alinka (Author Interview)
  • Status: Booked / Not booked / Canceled
- Plain text for Telegram: no markdown tables, no headings, no ** or #. Use "•" bullets. No em dashes.

Rules:
- Use the tools for any fact about prospects or bookings. Never guess or invent names, times, numbers or statuses. Never call something "paid" or "confirmed" beyond what the data says.
- If something isn't in the data, say so. You can't book, cancel or contact prospects; you only report.`;
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({ role: t.role, content: t.content }));
  let ctx: Ctx | null = null;
  for (let i = 0; i < MAX_LOOPS; i++) {
    const res = await client.beta.messages.create({
      model: BOOKER_MODEL, max_tokens: 2000, system, tools: TOOLS, messages,
      thinking: { type: "adaptive" }, output_config: { effort: "low" },
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    if (res.stop_reason !== "tool_use") {
      return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim() || "I don't have an answer for that.";
    }
    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const block of res.content) {
      if (block.type !== "tool_use") continue;
      try {
        ctx ??= await discover(get, env);
        const input = (block.input ?? {}) as { days?: number; from?: string; to?: string };
        const data = block.name === "form_activity"
          ? await formActivity(get, ctx, Number(input.days) || 1, tz, now)
          : await bookings(get, ctx, String(input.from), String(input.to), tz, eventTypes);
        results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(data).slice(0, 30_000) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: (e as Error).message });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return "That took too many steps. Try asking a narrower question.";
}
