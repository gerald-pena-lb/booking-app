import { NextResponse } from "next/server";
import { schedulerFailure } from "@/lib/api-errors";
import { availability } from "@/lib/booking";
import { getScheduler } from "@/lib/scheduler-env";

export const dynamic = "force-dynamic";

/** Union of the two calendars (round robin + Alinka). Each time says which calendar is open. */
export async function GET() {
  try {
    const sch = getScheduler();
    return NextResponse.json({ mode: sch.mode, slots: await availability(sch) });
  } catch (err) {
    return schedulerFailure(err);
  }
}
