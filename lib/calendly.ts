/**
 * Calendly implementation of the Scheduler (lib/scheduler.ts), on Calendly API v2:
 *   availability: GET  /event_type_available_times   (window of at most 31 days)
 *   booking:      POST /invitees                      (the Scheduling API; Calendly sends its normal invites)
 *   host lookup:  GET  /scheduled_events/{uuid}       (a round robin event type picks the host itself)
 * Two event types stand for the two calendars: the round robin (setters) and Alinka's.
 */
import {
  SchedulerBusyError, SchedulerConfigError, SlotUnavailableError, toIso,
  type Booked, type Invitee, type Pool, type Scheduler,
} from "./scheduler.ts";

export type CalendlyConfig = {
  token: string;
  /** Event type URIs (or bare UUIDs). */
  roundRobin: string;
  alinka: string;
  /** Optional. Exact name of a text question on the event types; the intake notes are sent as its answer. */
  notesQuestion?: string;
  /** Override for tests. */
  base?: string;
};

export class CalendlyError extends Error {
  status: number;
  title: string;
  details?: unknown;
  constructor(status: number, title: string, message: string, details?: unknown) {
    super(`Calendly ${status} ${title}: ${message}`);
    this.name = "CalendlyError";
    this.status = status;
    this.title = title;
    this.details = details;
  }
}

type Question = { name: string; type: string; position: number; enabled: boolean; required: boolean };
type Location = { kind?: string; location?: string };
export type EventType = { uri: string; name: string | null; active: boolean; pooling_type: string | null; locations: Location[] | null; custom_questions: Question[] };

const NO_INPUT_LOCATIONS = new Set(["google_conference", "zoom_conference", "microsoft_teams_conference", "gotomeeting_conference", "webex_conference", "inbound_call"]);
const WINDOW_DAYS = 14; // Calendly allows up to 31
const OPEN_TIMES_TTL_MS = 15_000;
const EVENT_TYPE_TTL_MS = 10 * 60_000;

/** What we'd send for this event type, and anything about its setup that would make booking fail. */
/** `phone` answers the event type's phone number question, if it has one. */
export function planFor(et: EventType, notes: string, notesQuestion?: string, phone?: string) {
  const problems: string[] = [];
  const label = `"${et.name ?? et.uri}"`;
  if (et.active === false) problems.push(`The event type ${label} is turned off in Calendly.`);

  let location: { kind: string; location?: string } | undefined;
  const loc = et.locations?.[0];
  if (et.pooling_type !== "round_robin" && loc?.kind) {
    if (NO_INPUT_LOCATIONS.has(loc.kind)) location = { kind: loc.kind };
    else if ((loc.kind === "physical" || loc.kind === "custom") && loc.location) location = { kind: loc.kind, location: loc.location };
    else problems.push(`The event type ${label} asks the invitee for a location or phone number (${loc.kind}). Use a conference link or a fixed location instead.`);
  }

  const qa: { question: string; answer: string; position: number }[] = [];
  for (const q of et.custom_questions ?? []) {
    if (!q.enabled) continue;
    if (notesQuestion && q.name === notesQuestion && (q.type === "text" || q.type === "string")) {
      // Single-line questions can't hold line breaks.
      const answer = (q.type === "string" ? notes.replace(/\s*\n\s*/g, " | ") : notes).slice(0, 1000);
      qa.push({ question: q.name, answer, position: q.position });
    } else if (q.type === "phone_number" && phone) {
      qa.push({ question: q.name, answer: phone, position: q.position });
    } else if (q.type === "phone_number" && q.required) {
      problems.push(`The event type ${label} requires a phone number, and none was given for this prospect.`);
    } else if (q.required) {
      problems.push(`The event type ${label} has a required question "${q.name}". We can't answer it, so make it optional or remove it.`);
    }
  }
  return { location, qa, problems };
}

export function createCalendlyScheduler(cfg: CalendlyConfig, fetchImpl: typeof fetch = fetch): Scheduler {
  const base = (cfg.base ?? "https://api.calendly.com").replace(/\/$/, "");
  const uriOf = (v: string) => (/^https?:\/\//.test(v) ? v : `${base}/event_types/${v}`);
  const EVENT: Record<Pool, string> = { setter: uriOf(cfg.roundRobin), alinka: uriOf(cfg.alinka) };

  /** Calls the API. Absolute URLs Calendly gives us are re-rooted on `base`, so we only ever talk to one host. */
  async function api<T>(method: "GET" | "POST", target: string, body?: unknown): Promise<T> {
    const u = /^https?:\/\//.test(target) ? new URL(target) : new URL(base + target);
    const res = await fetchImpl(base + u.pathname + u.search, {
      method,
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429) throw new SchedulerBusyError("Calendly rate limit reached");
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new CalendlyError(res.status, json?.title ?? "Error", json?.message ?? res.statusText, json?.details);
    return json as T;
  }

  const eventTypes = new Map<string, { at: number; et: EventType }>();
  async function eventType(pool: Pool): Promise<EventType> {
    const hit = eventTypes.get(pool);
    if (hit && Date.now() - hit.at < EVENT_TYPE_TTL_MS) return hit.et;
    const { resource } = await api<{ resource: EventType }>("GET", EVENT[pool]);
    eventTypes.set(pool, { at: Date.now(), et: resource });
    return resource;
  }

  let openCache: { at: number; value: Record<Pool, string[]> } | null = null;
  async function fetchOpen(fresh: boolean, now: number): Promise<Record<Pool, string[]>> {
    if (!fresh && openCache && Date.now() - openCache.at < OPEN_TIMES_TTL_MS) return openCache.value;
    // The start must be in the future; round up to the next minute with a little slack.
    const start = new Date(Math.ceil((now + 2 * 60_000) / 60_000) * 60_000);
    const end = new Date(start.getTime() + WINDOW_DAYS * 86_400_000);
    const one = async (pool: Pool) => {
      const q = new URLSearchParams({ event_type: EVENT[pool], start_time: start.toISOString(), end_time: end.toISOString() });
      const { collection } = await api<{ collection: { status: string; start_time: string }[] }>("GET", `/event_type_available_times?${q}`);
      return collection.filter((c) => c.status === "available").map((c) => toIso(c.start_time)).sort();
    };
    const [setter, alinka] = await Promise.all([one("setter"), one("alinka")]);
    openCache = { at: Date.now(), value: { setter, alinka } };
    return openCache.value;
  }

  return {
    mode: "calendly",
    openTimes: (now = Date.now()) => fetchOpen(false, now),

    async book(pool, startIso, who: Invitee, meta) {
      const et = await eventType(pool);
      const plan = planFor(et, meta.notes, cfg.notesQuestion, who.phone);
      if (plan.problems.length) throw new SchedulerConfigError(plan.problems.join(" "));

      // Re-check against live availability so a stale picker gives a clean "taken" answer.
      if (!(await fetchOpen(true, Date.now()))[pool].includes(startIso)) throw new SlotUnavailableError();

      const fullName = `${who.firstName} ${who.lastName}`.trim();
      const body = {
        event_type: EVENT[pool],
        start_time: startIso,
        invitee: { name: fullName, first_name: who.firstName, last_name: who.lastName || undefined, email: who.email, timezone: who.timezone },
        ...(plan.location ? { location: plan.location } : {}),
        ...(plan.qa.length ? { questions_and_answers: plan.qa } : {}),
      };
      let invitee: { event: string; cancel_url?: string; reschedule_url?: string };
      try {
        invitee = (await api<{ resource: typeof invitee }>("POST", "/invitees", body)).resource;
      } catch (err) {
        openCache = null;
        // The event type was just read successfully, so a 404/409 here means the time is gone.
        if (err instanceof CalendlyError && (err.status === 404 || err.status === 409)) throw new SlotUnavailableError();
        throw err;
      }
      openCache = null;

      // A round robin event type picks the host itself, so read who got it.
      let host = "our team";
      let hostEmail = "";
      try {
        const ev = await api<{ resource: { event_memberships?: { user_name?: string; user_email?: string }[] } }>("GET", invitee.event);
        const m = ev.resource.event_memberships?.[0];
        if (m?.user_name) host = m.user_name;
        if (m?.user_email) hostEmail = m.user_email;
      } catch { /* the booking exists; the host name is only for display */ }

      const out: Booked = { host, hostEmail, start: startIso, eventId: invitee.event, cancelUrl: invitee.cancel_url, rescheduleUrl: invitee.reschedule_url };
      return out;
    },
  };
}

/** Reads the Calendly settings from the environment. Returns null in sandbox mode (no token). */
export function calendlyConfigFromEnv(env: Record<string, string | undefined> = process.env): CalendlyConfig | null {
  if (!env.CALENDLY_TOKEN) return null;
  const missing = ["CALENDLY_ROUND_ROBIN_EVENT_TYPE", "CALENDLY_ALINKA_EVENT_TYPE"].filter((k) => !env[k]);
  if (missing.length) throw new SchedulerConfigError(`CALENDLY_TOKEN is set but ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} missing.`);
  return {
    token: env.CALENDLY_TOKEN,
    roundRobin: env.CALENDLY_ROUND_ROBIN_EVENT_TYPE!,
    alinka: env.CALENDLY_ALINKA_EVENT_TYPE!,
    notesQuestion: env.CALENDLY_NOTES_QUESTION || undefined,
    base: env.CALENDLY_API_BASE || undefined,
  };
}

export type Prefill = { first: string; last: string; email: string; phone: string };

/**
 * Contact details from a Calendly routing form submission. Calendly's external-URL redirect only
 * passes `name`, `email` and `submission_uuid`, so the phone has to be read back from the API.
 * Questions are matched by their label (first name, last name, name, email, phone).
 */
export async function fetchRoutingSubmission(cfg: CalendlyConfig, uuid: string, fetchImpl: typeof fetch = fetch): Promise<Prefill | null> {
  if (!/^[0-9a-f-]{16,64}$/i.test(uuid)) return null;
  const base = (cfg.base ?? "https://api.calendly.com").replace(/\/$/, "");
  const res = await fetchImpl(`${base}/routing_form_submissions/${uuid}`, { headers: { Authorization: `Bearer ${cfg.token}` } });
  if (!res.ok) return null;
  const json = (await res.json().catch(() => null)) as { resource?: { questions_and_answers?: { question?: string; answer?: string | null }[] } } | null;
  const out: Prefill = { first: "", last: "", email: "", phone: "" };
  let full = "";
  for (const qa of json?.resource?.questions_and_answers ?? []) {
    const q = (qa.question ?? "").toLowerCase();
    const a = String(qa.answer ?? "").trim().slice(0, 200);
    if (!a) continue;
    if (/first/.test(q)) out.first ||= a;
    else if (/last|surname/.test(q)) out.last ||= a;
    else if (/e-?mail/.test(q)) out.email ||= a;
    else if (/phone|mobile|contact number/.test(q)) out.phone ||= a;
    else if (/name/.test(q)) full ||= a;
  }
  if (full && !out.first) {
    const [f, ...rest] = full.split(/\s+/);
    out.first = f;
    out.last ||= rest.join(" ");
  }
  return out;
}
