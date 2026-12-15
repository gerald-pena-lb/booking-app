import { NextResponse } from "next/server";
import { SchedulerBusyError, SchedulerConfigError } from "./scheduler.ts";

/** Maps scheduler failures to responses. Setup problems are logged in full but shown to the prospect in plain words. */
export function schedulerFailure(err: unknown) {
  if (err instanceof SchedulerBusyError) {
    return NextResponse.json({ error: "busy", message: "We're a little busy. Please try again in a moment." }, { status: 429 });
  }
  if (err instanceof SchedulerConfigError) {
    console.error("[scheduler] setup problem:", err.message);
    return NextResponse.json({ error: "not_configured", message: "Booking isn't available right now. Please try again shortly." }, { status: 503 });
  }
  const details = (err as { details?: unknown })?.details;
  console.error("[scheduler] failed:", err instanceof Error ? err.message : err, details ? JSON.stringify(details).slice(0, 1500) : "");
  return NextResponse.json({ error: "failed", message: "We couldn't reach the calendar. Please try again." }, { status: 502 });
}
