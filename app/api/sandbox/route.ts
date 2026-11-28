import { NextResponse } from "next/server";
import { calendar } from "@/lib/calendar";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({ events: await calendar.listEvents() });
}
