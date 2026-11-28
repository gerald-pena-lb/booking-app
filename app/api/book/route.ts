import { NextResponse } from "next/server";
import { calendar } from "@/lib/calendar";
import { HOSTS, ROUND_ROBIN_POOL, type HostId } from "@/lib/config";
import { leads } from "@/lib/leads";
import { SERVICES } from "@/lib/questions";
import { clean, endMessage, outputBlock, pickSetter, route } from "@/lib/routing";
import { slotEnd } from "@/lib/slots";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const first = String(body?.firstName ?? "").trim();
  const last = String(body?.lastName ?? "").trim();
  if (!first) return NextResponse.json({ error: "firstName is required" }, { status: 400 });
  const name = `${first} ${last}`.trim();
  const answers = clean(body?.answers);
  const detail = String(body?.detail ?? "").trim().slice(0, 500);

  const d = route(answers, detail);
  const log: string[] = [`Route: ${d.route.toUpperCase()}`, `Why: ${d.reason}`];

  // Nurture: no call is booked, the prospect goes on a resource list.
  if (d.route === "nurture") {
    const output = outputBlock(name, answers, d);
    leads().push({ name, at: Date.now(), output });
    return NextResponse.json({ kind: "nurture", message: endMessage(d), output, log });
  }

  const start = Date.parse(body?.slot);
  if (Number.isNaN(start)) return NextResponse.json({ error: "slot is required" }, { status: 400 });
  const end = slotEnd(start);

  let host: HostId | null = null;
  if (d.route === "alinka") {
    if (await calendar.isFree("alinka", start, end)) host = "alinka";
    else {
      log.push("Alinka is not free at that time");
      return NextResponse.json({ error: "That time isn't available. Please pick another time.", log }, { status: 409 });
    }
  } else {
    const events = await calendar.listEvents();
    const last = events.filter((e) => e.routedBy === "setter").sort((x, y) => (x.createdAt ?? 0) - (y.createdAt ?? 0)).at(-1)?.host ?? null;
    const free: HostId[] = [];
    for (const h of ROUND_ROBIN_POOL) if (await calendar.isFree(h, start, end)) free.push(h);
    host = pickSetter(free, last);
    log.push(`Last setter booking: ${last ?? "none"}; free at that time: [${free.join(", ")}]`);
    if (!host) return NextResponse.json({ error: "That time was just taken. Please pick another time.", log }, { status: 409 });
  }

  const output = outputBlock(name, answers, d, host);
  log.push(`Assigned to ${HOSTS[host].name}`);
  const event = await calendar.createEvent({
    host, start, end,
    title: `${SERVICES[d.primary]}: ${name}`,
    attendee: { name },
    routedBy: d.route === "alinka" ? "alinka" : "setter",
    score: d.score,
    notes: output,
  });
  return NextResponse.json({ kind: "booked", event, host: HOSTS[host].name, hostEmail: HOSTS[host].email, message: endMessage(d), output, log });
}
