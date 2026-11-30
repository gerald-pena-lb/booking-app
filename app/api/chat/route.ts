import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { runTurn, sanitizeHistory, type Notes } from "@/lib/chat";
import { clean } from "@/lib/routing";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "not_configured", message: "The chat isn't set up yet (missing ANTHROPIC_API_KEY)." }, { status: 503 });
  }
  const body = await req.json().catch(() => null);
  const first = String(body?.firstName ?? "").trim().slice(0, 60);
  if (!first) return NextResponse.json({ error: "firstName is required" }, { status: 400 });

  const notes: Notes = {};
  for (const [k, v] of Object.entries(body?.notes ?? {})) if (typeof v === "string") notes[k] = v.slice(0, 500);

  try {
    const client = new Anthropic();
    const result = await runTurn(client, first, sanitizeHistory(body?.messages), clean(body?.answers), notes);
    if (result.refused) return NextResponse.json({ error: "refused", message: "Let's get you booked and our team will take it from here." }, { status: 200 });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "busy", message: "We're a little busy. Please try again in a moment." }, { status: 429 });
    if (err instanceof Anthropic.AuthenticationError) return NextResponse.json({ error: "not_configured", message: "The chat isn't set up correctly (API key rejected)." }, { status: 503 });
    console.error("[chat] failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "failed", message: "Something went wrong with the chat." }, { status: 502 });
  }
}
