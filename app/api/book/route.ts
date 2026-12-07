import { NextResponse } from "next/server";
import { handleBooking } from "@/lib/booking";
import { calendar } from "@/lib/calendar";
import { leads } from "@/lib/leads";
import { clean } from "@/lib/routing";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const firstName = String(body?.firstName ?? "").trim().slice(0, 60);
  const lastName = String(body?.lastName ?? "").trim().slice(0, 60);
  if (!firstName) return NextResponse.json({ error: "firstName is required" }, { status: 400 });

  const slot = body?.slot ? Date.parse(body.slot) : undefined;
  const choice = body?.choice === "alinka" || body?.choice === "keep" ? body.choice : undefined;
  const out = await handleBooking(calendar, {
    firstName,
    lastName,
    answers: clean(body?.answers),
    detail: String(body?.detail ?? "").trim().slice(0, 500),
    slot,
    choice,
  });

  if (out.kind === "error") return NextResponse.json({ error: out.error, log: out.log }, { status: out.status });
  if (out.kind === "nurture") leads().push({ name: `${firstName} ${lastName}`.trim(), at: Date.now(), output: out.output });
  return NextResponse.json(out);
}
