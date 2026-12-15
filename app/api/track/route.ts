import { NextResponse } from "next/server";
import { calendlyConfigFromEnv, fetchRoutingSubmission } from "@/lib/calendly";
import { normalizePhone } from "@/lib/names";
import { clientKey, createLimiter } from "@/lib/ratelimit";
import { formatProgress, sendTelegram, telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const perIp = createLimiter(10, 10 * 60_000);
const overall = createLimiter(300, 60 * 60_000);
/** One alert per prospect per event (per server instance). */
const sent = new Set<string>();

/**
 * Booker T progress alerts: "started" when a prospect arrives from the routing form, "left" when they
 * leave before booking. Only prospects with a real Calendly routing form submission count, and their
 * contact details come from Calendly, not from the browser.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const event = body?.event === "started" || body?.event === "left" ? body.event : null;
  const submission = String(body?.submission ?? "");
  if (!event || !submission) return NextResponse.json({ ok: false }, { status: 400 });
  if (!telegramEnabled()) return NextResponse.json({ ok: true, sent: false });
  const key = `${event}:${submission}`;
  if (sent.has(key)) return NextResponse.json({ ok: true, sent: false });
  if (!perIp.hit(clientKey(req)) || !overall.hit("all")) return NextResponse.json({ ok: false }, { status: 429 });

  const cfg = calendlyConfigFromEnv();
  const who = cfg ? await fetchRoutingSubmission(cfg, submission).catch(() => null) : null;
  if (!who) return NextResponse.json({ ok: false }, { status: 404 });
  sent.add(key);
  if (sent.size > 5000) sent.clear();

  const answers: Record<string, string> = {};
  if (body?.answers && typeof body.answers === "object") {
    for (const [k, v] of Object.entries(body.answers)) if (/^q\d$/.test(k) && typeof v === "string" && v.length < 4) answers[k] = v;
  }
  await sendTelegram(formatProgress({
    event,
    name: `${who.first} ${who.last}`.trim(),
    email: who.email,
    phone: normalizePhone(who.phone) || who.phone,
    slot: typeof body?.slot === "string" ? body.slot : undefined,
    answers,
  }, process.env.NOTIFY_TIMEZONE || "America/New_York"));
  return NextResponse.json({ ok: true, sent: true });
}
