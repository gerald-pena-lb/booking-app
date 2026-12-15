import { createHash } from "node:crypto";

/** Secret Telegram sends back with every webhook call, derived from the bot token so no extra env var is needed. */
export const webhookSecret = (token: string) => createHash("sha256").update(`booker-t:${token}`).digest("hex").slice(0, 48);

export const allowedChats = (env: Record<string, string | undefined> = process.env) =>
  (env.TELEGRAM_CHAT_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export async function tg(token: string, method: string, body: unknown, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.json().catch(() => ({ ok: false }));
}

let me: string | null = null;
/** The bot's own @username (lowercase, no @), looked up once. */
export async function botUsername(token: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (me) return me;
  const r = await tg(token, "getMe", {}, fetchImpl);
  me = String(r?.result?.username ?? "").toLowerCase();
  return me;
}

type Msg = { text?: string; chat?: { type?: string }; reply_to_message?: { from?: { username?: string } } };
/**
 * In a private chat every message is for us. In a group, only messages that mention us by @username,
 * reply to one of our messages, or are a command addressed to us (or to no bot in particular).
 * Messages for other bots (e.g. "@foxxy_lb_bot report") are ignored.
 */
export function isForMe(msg: Msg, username: string): boolean {
  if (msg.chat?.type === "private") return true;
  const text = (msg.text ?? "").toLowerCase();
  if (!username) return false;
  if (text.includes(`@${username}`)) return true;
  if ((msg.reply_to_message?.from?.username ?? "").toLowerCase() === username) return true;
  const cmd = text.match(/^\/\w+(@\w+)?/);
  return Boolean(cmd && !cmd[1]); // a bare "/chatid" with no @bot
}
