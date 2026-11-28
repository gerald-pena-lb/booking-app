import { NextResponse } from "next/server";
import { calendar } from "@/lib/calendar";
import { HOSTS, ROUND_ROBIN_POOL, type HostId } from "@/lib/config";
import { SERVICES, VISION_MAX } from "@/lib/questions";
import { clean, pickRoundRobin, route } from "@/lib/routing";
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
  const answers = clean(body?.answers);
  const vision = String(body?.vision ?? "").trim().slice(0, VISION_MAX);

  const end = slotEnd(start);
  const log: string[] = [];
  const decision = route(answers);
  log.push(`Answers: ${JSON.stringify(answers)}`);
  log.push(`Service fit: ${SERVICES[decision.service].name}`);
  log.push(`Score ${decision.score}/18 · budget signal ${decision.budget}/6 · finished: ${decision.complete}`);
  log.push(`Rule: ${decision.rule} (${decision.reason})`);

  let host: HostId | null = null;
  let routedBy: "ready" | "round-robin" | "fallback" = decision.rule;

  if (decision.rule === "ready") {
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
    title: `${SERVICES[decision.service].name}: ${first} ${last}`,
    attendee: { name: `${first} ${last}` },
    routedBy,
    service: decision.service,
    score: decision.score,
    notes: vision || undefined,
  });
  return NextResponse.json({
    event,
    host: HOSTS[host].name,
    hostEmail: HOSTS[host].email,
    service: SERVICES[decision.service],
    log,
  });
}
