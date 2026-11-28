import { NextResponse } from "next/server";
import { calendar } from "@/lib/calendar";
import { HOSTS, ROUND_ROBIN_POOL, type Answers, type HostId } from "@/lib/config";
import { pickRoundRobin, route } from "@/lib/routing";
import { slotEnd } from "@/lib/slots";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const first = String(body?.firstName ?? "").trim();
  const last = String(body?.lastName ?? "").trim();
  const start = Date.parse(body?.slot);
  if (!first || !last || Number.isNaN(start)) {
    return NextResponse.json({ error: "firstName, lastName and slot are required" }, { status: 400 });
  }
  // Keep only valid y/n answers; anything else counts as unanswered.
  const answers: Answers = {};
  for (const k of ["who", "where", "when"] as const) {
    const v = body?.answers?.[k];
    if (v === "y" || v === "n") answers[k] = v;
  }

  const end = slotEnd(start);
  const log: string[] = [];
  const decision = route(answers);
  log.push(`Answers: ${JSON.stringify(answers)}`);
  log.push(`Rule: ${decision.rule} (${decision.reason})`);

  let host: HostId | null = null;
  let routedBy: "all-yes" | "round-robin" | "fallback" = decision.rule;

  if (decision.rule === "all-yes") {
    if (await calendar.isFree("alinka", start, end)) host = "alinka";
    else {
      log.push("Alinka is busy at that time -> falling back to round robin");
      routedBy = "fallback";
    }
  }
  if (!host) {
    const events = await calendar.listEvents();
    const counts: Record<string, number> = {};
    for (const e of events) if (e.routedBy === "round-robin" || e.routedBy === "fallback") counts[e.host] = (counts[e.host] ?? 0) + 1;
    const free: HostId[] = [];
    for (const h of ROUND_ROBIN_POOL) if (await calendar.isFree(h, start, end)) free.push(h);
    log.push(`Round robin counts: ${JSON.stringify(counts)}; free: [${free.join(", ")}]`);
    host = pickRoundRobin(free, counts);
    if (routedBy !== "fallback") routedBy = "round-robin";
  }
  if (!host) return NextResponse.json({ error: "That time was just taken. Please pick another slot.", log }, { status: 409 });

  log.push(`Assigned to ${HOSTS[host].name}`);
  const event = await calendar.createEvent({
    host,
    start,
    end,
    title: `Booking: ${first} ${last}`,
    attendee: { name: `${first} ${last}` },
    routedBy,
  });
  return NextResponse.json({ event, host: HOSTS[host].name, hostEmail: HOSTS[host].email, log });
}
