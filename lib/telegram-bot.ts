import { createHash } from "node:crypto";

/** Secret Telegram sends back with every webhook call, derived from the bot token so no extra env var is needed. */
export const webhookSecret = (token: string) => createHash("sha256").update(`booker-t:${token}`).digest("hex").slice(0, 48);

export const allowedChats = (env: Record<string, string | undefined> = process.env) =>
  (env.TELEGRAM_CHAT_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export async function tg(token: string, method: string, body: unknown, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.json().catch(() => ({ ok: false }));
}
