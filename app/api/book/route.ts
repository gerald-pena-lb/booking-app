import { NextResponse } from "next/server";
import { schedulerFailure } from "@/lib/api-errors";
import { handleBooking } from "@/lib/booking";
import { leads } from "@/lib/leads";
import { normalizePhone } from "@/lib/names";
import { clean } from "@/lib/routing";
import { getScheduler } from "@/lib/scheduler-env";
import { formatAlert, sendTelegram, telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validZone = (z: string) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } };

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const firstName = String(body?.firstName ?? "").trim().slice(0, 60);
  const lastName = String(body?.lastName ?? "").trim().slice(0, 60);
  if (!firstName) return NextResponse.json({ error: "firstName is required" }, { status: 400 });
  const email = String(body?.email ?? "").trim().slice(0, 200);
  const phone = normalizePhone(String(body?.phone ?? "").slice(0, 40));
  const tz = String(body?.timezone ?? "");

  try {
    const sch = getScheduler();
    // Calendly sends the invite to the invitee's email, so it's required there.
    if (sch.mode === "calendly" && !EMAIL.test(email)) {
      return NextResponse.json({ error: "A valid email is required to book." }, { status: 400 });
    }
    // Both Calendly event types ask for a phone number.
    if (sch.mode === "calendly" && !phone) {
      return NextResponse.json({ error: "A phone number with country code is required to book." }, { status: 400 });
    }
    const input = {
      firstName,
      lastName,
      email,
      phone,
      timezone: validZone(tz) ? tz : "UTC",
      answers: clean(body?.answers),
      detail: String(body?.detail ?? "").trim().slice(0, 500),
      slot: typeof body?.slot === "string" ? body.slot : undefined,
      choice: body?.choice === "alinka" || body?.choice === "keep" ? body.choice : undefined,
    } as const;
    const out = await handleBooking(sch, input);
    if (out.kind === "error") return NextResponse.json({ error: out.error, log: out.log }, { status: out.status });
    if (out.kind === "nurture") leads().push({ name: `${firstName} ${lastName}`.trim(), at: Date.now(), output: out.output });
    if ((out.kind === "booked" || out.kind === "nurture") && telegramEnabled()) {
      // Awaited so the serverless function doesn't stop before it's sent; sendTelegram never throws and times out after 4s.
      await sendTelegram(formatAlert({
        kind: out.kind, name: `${firstName} ${lastName}`.trim(), email, phone, timezone: input.timezone,
        answers: input.answers, detail: input.detail, decision: out.decision,
        ...(out.kind === "booked" ? { pool: out.pool, start: out.start, host: out.host, rescheduleUrl: out.rescheduleUrl, cancelUrl: out.cancelUrl } : {}),
      }, process.env.NOTIFY_TIMEZONE || "America/New_York"));
    }
    // Internal routing details stay on the server.
    const { decision: _d, ...publicOut } = out as typeof out & { decision?: unknown };
    return NextResponse.json(publicOut);
  } catch (err) {
    return schedulerFailure(err);
  }
}
