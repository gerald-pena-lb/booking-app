import { NextResponse } from "next/server";
import { availability } from "@/lib/booking";
import { calendar } from "@/lib/calendar";

export const dynamic = "force-dynamic";

/** Union of the two calendars (round robin + Alinka). Each time says which calendar is open. */
export async function GET() {
  return NextResponse.json({ slots: await availability(calendar) });
}
