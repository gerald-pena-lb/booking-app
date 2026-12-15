import { NextResponse } from "next/server";
import { calendlyGet, discover } from "@/lib/booker";
import { calendlyConfigFromEnv } from "@/lib/calendly";
import { tg, webhookSecret } from "@/lib/telegram-bot";

export const dynamic = "force-dynamic";

/**
 * GET /api/telegram/setup: points the bot's webhook at this deployment's /api/telegram and checks
 * that Calendly data can be read. Safe to call any time: it only ever registers this app's own URL.
 */
export async function GET() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ ok: false, error: "TELEGRAM_BOT_TOKEN missing" }, { status: 503 });
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) return NextResponse.json({ ok: false, error: "No production URL" }, { status: 503 });
  const url = `https://${host}/api/telegram`;
  const hook = await tg(token, "setWebhook", { url, secret_token: webhookSecret(token), allowed_updates: ["message"], drop_pending_updates: true });
  let calendly: unknown = "not connected";
  const cfg = calendlyConfigFromEnv();
  if (cfg) {
    try { const c = await discover(calendlyGet(cfg)); calendly = { ok: true, organization: c.org, routing_form: c.form }; }
    catch (e) { calendly = { ok: false, error: (e as Error).message }; }
  }
  return NextResponse.json({ ok: Boolean(hook?.ok), webhook: url, telegram: hook?.description ?? hook, calendly });
}
