import { NextResponse } from "next/server";
import { calendar } from "@/lib/calendar";
import { HOSTS, type HostId } from "@/lib/config";
import { generateSlots, slotEnd } from "@/lib/slots";

export const dynamic = "force-dynamic";

/** A slot is offered if at least one host is free (routing happens after the slot is chosen). */
export async function GET() {
  const hosts = Object.keys(HOSTS) as HostId[];
  const slots: number[] = [];
  for (const s of generateSlots()) {
    const free = await Promise.all(hosts.map((h) => calendar.isFree(h, s, slotEnd(s))));
    if (free.some(Boolean)) slots.push(s);
  }
  return NextResponse.json({ slots: slots.map((s) => new Date(s).toISOString()) });
}
