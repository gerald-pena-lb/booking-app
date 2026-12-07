/**
 * Setup helper. Run:  CALENDLY_TOKEN=... npm run calendly:check
 *  1. Lists your active event types (name, type, URI) so you can pick the two to use.
 *  2. If CALENDLY_ROUND_ROBIN_EVENT_TYPE and CALENDLY_ALINKA_EVENT_TYPE are set, checks each one can be booked
 *     through the API and counts its open times. Read-only: it never books anything.
 */
import { planFor, type EventType } from "../lib/calendly.ts";

const token = process.env.CALENDLY_TOKEN;
if (!token) { console.error("Set CALENDLY_TOKEN first (a Calendly personal access token)."); process.exit(1); }
const base = (process.env.CALENDLY_API_BASE ?? "https://api.calendly.com").replace(/\/$/, "");

async function get<T>(path: string): Promise<T> {
  const u = /^https?:\/\//.test(path) ? new URL(path) : new URL(base + path);
  const res = await fetch(base + u.pathname + u.search, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${j.title ?? ""} ${j.message ?? res.statusText} (${u.pathname})`);
  return j as T;
}
const uriOf = (v: string) => (/^https?:\/\//.test(v) ? v : `${base}/event_types/${v}`);

let me: { resource: { name: string; current_organization: string } };
try {
  me = await get("/users/me");
} catch (e) {
  console.error(`Could not sign in to Calendly: ${(e as Error).message}\nCheck the token is a current personal access token with the scopes users:read, event_types:read, scheduled_events:read and scheduled_events:write.`);
  process.exit(1);
}
console.log(`Token works. Signed in as ${me.resource.name}.\n`);

const q = new URLSearchParams({ organization: me.resource.current_organization, active: "true", count: "100" });
const list = await get<{ collection: (EventType & { profile?: { name?: string } })[] }>(`/event_types?${q}`);
console.log("Active event types in your organization:\n");
for (const e of list.collection) {
  console.log(`  ${e.name}`);
  console.log(`    type: ${e.pooling_type ?? "solo"}   owner: ${e.profile?.name ?? "?"}`);
  console.log(`    uri:  ${e.uri}\n`);
}

const picks: [string, string | undefined][] = [["Round robin (setters)", process.env.CALENDLY_ROUND_ROBIN_EVENT_TYPE], ["Alinka", process.env.CALENDLY_ALINKA_EVENT_TYPE]];
if (picks.every(([, v]) => !v)) { console.log("Next: set CALENDLY_ROUND_ROBIN_EVENT_TYPE and CALENDLY_ALINKA_EVENT_TYPE to two of the URIs above, then run this again."); process.exit(0); }

let bad = false;
for (const [label, v] of picks) {
  console.log(`--- ${label} ---`);
  if (!v) { console.log("  not set\n"); bad = true; continue; }
  try {
    const uri = uriOf(v);
    const { resource: et } = await get<{ resource: EventType }>(uri);
    const plan = planFor(et, "test", process.env.CALENDLY_NOTES_QUESTION, "+10000000000");
    const start = new Date(Math.ceil((Date.now() + 120_000) / 60_000) * 60_000);
    const end = new Date(start.getTime() + 14 * 86_400_000);
    const t = await get<{ collection: { status: string }[] }>(`/event_type_available_times?${new URLSearchParams({ event_type: uri, start_time: start.toISOString(), end_time: end.toISOString() })}`);
    const open = t.collection.filter((c) => c.status === "available").length;
    console.log(`  ${et.name} (${et.pooling_type ?? "solo"}), ${open} open times in the next 14 days`);
    if (label.startsWith("Round") && et.pooling_type !== "round_robin") { console.log("  PROBLEM: this is not a round robin event type."); bad = true; }
    if (plan.problems.length) { bad = true; for (const p of plan.problems) console.log(`  PROBLEM: ${p}`); } else console.log("  OK: can be booked through the API.");
    if (open === 0) console.log("  NOTE: no open times. Check the event type's availability.");
  } catch (e) { bad = true; console.log(`  PROBLEM: ${(e as Error).message}`); }
  console.log();
}
process.exit(bad ? 1 : 0);
