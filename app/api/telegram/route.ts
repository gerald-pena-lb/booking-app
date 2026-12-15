import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { askBooker, calendlyGet, type BookerTurn } from "@/lib/booker";
import { calendlyConfigFromEnv } from "@/lib/calendly";
import { allowedChats, botUsername, isForMe, tg, webhookSecret } from "@/lib/telegram-bot";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const seen = new Set<number>();
const histories = new Map<string, BookerTurn[]>();

/** Telegram webhook: Gerald's messages to Booker T. Only the chats in TELEGRAM_CHAT_ID get answers. */
export async function POST(req: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || req.headers.get("x-telegram-bot-api-secret-token") !== webhookSecret(token)) return NextResponse.json({ ok: false }, { status: 401 });
  const update = await req.json().catch(() => null);
  const msg = update?.message;
  if (!msg?.text || typeof update.update_id !== "number" || seen.has(update.update_id)) return NextResponse.json({ ok: true });
  seen.add(update.update_id);
  if (seen.size > 1000) seen.clear();
  const chat = String(msg.chat?.id ?? "");
  const me = await botUsername(token);
  if (!isForMe(msg, me)) return NextResponse.json({ ok: true }); // a message for another bot, or group chatter
  // Strip our own @username; leave other mentions in place.
  const text = String(msg.text).replace(new RegExp(`@${me}\\b`, "gi"), "").replace(/^(\/\w+)@\w+/, "$1").trim().slice(0, 2000);
  const replyTo = msg.chat?.type === "private" ? {} : { reply_parameters: { message_id: msg.message_id } };
  if (text === "/chatid") {
    // Not a secret: lets Gerald find a group's id so he can add it to TELEGRAM_CHAT_ID.
    await tg(token, "sendMessage", { chat_id: chat, text: `This chat's id is ${chat}`, ...replyTo });
    return NextResponse.json({ ok: true });
  }
  if (!allowedChats().includes(chat)) return NextResponse.json({ ok: true }); // ignore strangers
  if (text === "/start") {
    await tg(token, "sendMessage", { chat_id: chat, text: "Booker T here. Ask me things like:\n• Who filled the form today?\n• Who didn't book this week?\n• Did Jane book?\n• What's booked with Alinka tomorrow?" });
    return NextResponse.json({ ok: true });
  }
  if (text === "/reset") { histories.delete(chat); await tg(token, "sendMessage", { chat_id: chat, text: "Fresh start." }); return NextResponse.json({ ok: true }); }

  await tg(token, "sendChatAction", { chat_id: chat, action: "typing" });
  let reply: string;
  try {
    const cfg = calendlyConfigFromEnv();
    if (!cfg) throw new Error("Calendly isn't connected (CALENDLY_TOKEN missing).");
    const history = [...(histories.get(chat) ?? []), { role: "user" as const, content: text }].slice(-12);
    reply = await askBooker(new Anthropic(), calendlyGet(cfg), history);
    histories.set(chat, [...history, { role: "assistant" as const, content: reply }].slice(-12));
  } catch (e) {
    console.error("[booker] failed:", (e as Error).message);
    reply = `Sorry, I hit a problem: ${(e as Error).message}`;
  }
  for (let i = 0; i < reply.length; i += 4000) await tg(token, "sendMessage", { chat_id: chat, text: reply.slice(i, i + 4000), disable_web_page_preview: true, ...replyTo });
  return NextResponse.json({ ok: true });
}
