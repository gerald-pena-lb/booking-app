import { NextResponse } from "next/server";
import { calendlyConfigFromEnv, fetchRoutingSubmission } from "@/lib/calendly";
import { normalizePhone } from "@/lib/names";

export const dynamic = "force-dynamic";

/** GET /api/prefill?submission=<uuid>: the prospect's contact details from their Calendly routing form answers. */
export async function GET(req: Request) {
  const uuid = new URL(req.url).searchParams.get("submission") ?? "";
  try {
    const cfg = calendlyConfigFromEnv();
    if (!cfg) return NextResponse.json({ found: false });
    const p = await fetchRoutingSubmission(cfg, uuid);
    if (!p) return NextResponse.json({ found: false });
    return NextResponse.json({ found: true, first: p.first, last: p.last, email: p.email, phone: normalizePhone(p.phone) });
  } catch {
    return NextResponse.json({ found: false });
  }
}
