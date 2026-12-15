# booking-app

Calendly-style booking link with routing. Next.js (App Router) on Vercel. Sandbox calendars for now; Supabase later.

## Flow
1. Calendly redirects to `/` or `/book` with the prospect's name (`invitee_first_name`, `invitee_last_name`, `invitee_full_name`, `first_name`, `last_name`, `name`). The name is carried through.
2. `/book` – calendar: pick a day and time. The picker shows the union of two calendars: the round robin (Alain + Luis) and Alinka's.
3. A short chat (Claude Sonnet 5.5) that adapts to what the prospect says and works through the six intake questions. "Skip the chat and just book" is always available.
4. Thank-you page: "Thank you [first name]. Your meeting with [host] is on [time]." plus the route-specific closing message. A collapsed **Presenter view** shows the internal output block and routing log.
5. `/sandbox` – events per host (with intake notes) and the nurture list.

## Chat (`lib/chat.ts`, `app/api/chat/route.ts`)
- The model runs the conversation and calls a `record_answer` tool as it maps replies to the six questions. It can pick up several answers from one message, skip what it already knows, and ask one follow-up on vague answers.
- It never sees the scoring, thresholds or routing. Routing runs in code (`lib/routing.ts`) on the recorded answers, so the chat can't be talked into a route.
- Needs `ANTHROPIC_API_KEY` (server-side env var). Without it the chat shows a setup message and "Skip the chat and just book" still works.
- Request settings: `claude-sonnet-5-5`, adaptive thinking, effort `low`, and the server-side refusal fallback (`fallbacks: "default"`).
- Limits: 800 characters per message, 40 messages, 6 tool loops per turn. Rate limits: 40 chat requests per 10 minutes per IP and 600 per hour overall (a full intake is roughly 8-12 requests). Over the limit, the chat says so and "Skip the chat and just book" still works.
- The rate limit lives in server memory (`lib/ratelimit.ts`). On Vercel each serverless instance has its own, so it slows abuse down but isn't a hard cap. Move it to a shared store (Supabase or Upstash) when the database is attached. Tune with the optional env vars `CHAT_RATE_LIMIT` and `CHAT_GLOBAL_LIMIT`.

## Logic (from the intake spec)
- Questions + options: `lib/questions.ts` (client-safe). Points: `lib/scoring.ts` (server only). Max 12.
- Service matching, routing, output block: `lib/routing.ts` (unit-tested: `npm test`).
- **Direct to Alinka** only if ALL hold: score ≥ 9, Q5 = a/b, Q4 = a/b, Q6 = b/c. Otherwise **setter** (Alain / Luis). Unclear, contradictory or unfinished answers go to a setter.
- **Nurture** (no call booked): Q3 = a AND Q6 = a AND Q4 = d. Logged on the nurture list.
- **Setter round robin:** the setter who did not get the last setter booking, or the other if they're busy at the chosen time.

## Calendars: sandbox or Calendly
The app talks to a `Scheduler` (`lib/scheduler.ts`) with two calendars: the **round robin** (setters) and **Alinka**.
- **No `CALENDLY_TOKEN`** → in-memory sandbox (default; what the demo uses).
- **`CALENDLY_TOKEN` set** → Calendly (`lib/calendly.ts`). Availability comes from `GET /event_type_available_times` for the two event types, so Calendly's own Google/Outlook sync is what decides who is free. Bookings are made with `POST /invitees` (the Scheduling API), and Calendly sends its normal invites and notifications. Calendly's round robin picks the setter itself, so the host is read back after booking.

### Calendly setup
1. In Calendly, create a **personal access token** (Profile > Developer > Personal access tokens) as an organization owner or admin, with the scopes `users:read`, `event_types:read`, `scheduled_events:read` and `scheduled_events:write`.
2. Have two event types: a **round robin** one for the setters, and Alinka's own.
3. Run `CALENDLY_TOKEN=... npm run calendly:check`. It lists your event types with their URIs. Set the two env vars below, run it again, and it checks each event type can be booked through the API (read-only, it never books).
4. In Vercel add the variables, then redeploy:

| Variable | Value |
|---|---|
| `CALENDLY_TOKEN` | the personal access token |
| `CALENDLY_ROUND_ROBIN_EVENT_TYPE` | the round robin event type URI (or its UUID) |
| `CALENDLY_ALINKA_EVENT_TYPE` | Alinka's event type URI (or its UUID) |
| `CALENDLY_NOTES_QUESTION` | optional: the exact name of a text question on both event types, to receive the intake notes (see below) |

Event type requirements (the app reports a clear error in the server log if one isn't met):
- Active. No payment required.
- **No required custom questions** other than a phone number question, since the app can't answer them. A phone number question (required or not) is answered with the prospect's phone, which `/book` asks for in Calendly mode (international form, for example +15551234567) unless the redirect passes `phone`, `phone_number` or `invitee_phone`.
- Location: a conference link (Zoom, Meet, Teams, GoTo, Webex), inbound call, or a single fixed location. Not "ask the invitee" or "outbound call". Round robin event types are booked without a location, as Calendly requires.
- **The prospect's email is required** (Calendly sends the invite to it). It is read from the redirect's `invitee_email` / `email`; if it's missing, `/book` asks for it.
- To get the intake notes onto the booking, add an optional text question (for example "Intake notes") to both event types and set `CALENDLY_NOTES_QUESTION` to its exact name. Without it, the notes are only in the app's Presenter view.

Limits and caveats:
- Calendly caps booking creation at 10/minute, 50/hour and 100/day on paid non-Enterprise plans, and 5/day on free plans. Past the cap the prospect sees a "try again" message.
- The Scheduling API is documented, but this integration was tested against a fake Calendly built from those docs, not against a live account. Run `npm run calendly:check` first, and make a test booking before sharing the link.
- Anyone can still book your event types directly on Calendly's own pages, bypassing the routing here.
- The "offer" is not a hold: nothing is booked on the setter calendar while the prospect decides.

## Two calendars: how a time is booked (`lib/booking.ts`, unit-tested)
| Prospect | Chosen time | What happens |
|---|---|---|
| Ready for Alinka | Alinka is free | Booked with Alinka |
| Ready for Alinka | Only the round robin is free | **Nothing is booked yet.** They see: "Okay. Just a moment ago you were automatically scheduled with [setter, or \"one of our publishing consultants\" when Calendly picks them] on [time], but based on what you shared, it looks like this is a good fit to talk to our co-founder directly. You can keep your time with our publishing consultant and get sent to Alinka eventually, or you can book your time with Alinka here." with Alinka's open times. |
| ↳ chooses an Alinka time | | Booked with Alinka. The setter time is never taken. |
| ↳ keeps their time | | Booked with the setter at the original time. The intake notes say to send them on to Alinka after the setter call. |
| Not ready | Only Alinka is free | Asked to pick another time from the round robin calendar. Nothing is booked. |
| Ready, but Alinka has no open times at all | | Booked with a setter and flagged, rather than dead-ending. |

The offer is not a hold: the setter's time is only taken if they choose to keep it. If it's gone by then, they're asked to pick another time. The "book Alinka" choice is re-checked on the server, so only prospects who qualified can take it.

## Where this differs from the spec (form vs. conversation)
- Free-text mapping and follow-ups don't exist in a form: options are buttons. Q2 "specific, measurable" = the prospect's own words contain a number; otherwise 1 point; "Not sure yet" = 0.
- The prospect picks the time first, so the setter "48-hour slot" rule becomes "free at the chosen time". If Alinka isn't free then, a ready prospect is offered her calendar (see Two calendars) and is not silently downgraded to a setter.
- Service-matching combinations the spec doesn't cover use fallbacks (see `matchService`); "contradictory" = no business (Q3 = a) with Q2 = d or Q6 = c.
- **Q6 price bands are placeholders** (`PRICE_BANDS` in `lib/questions.ts`): replace with the real ranges.

## Run
```bash
npm install
npm run dev     # http://localhost:3000
npm test        # routing unit tests
```
Deploy: import the repo in Vercel (`vercel.json` is included) and add `ANTHROPIC_API_KEY` under Settings > Environment Variables (see `.env.example`), then redeploy.

## Next steps
- **Google Calendar**: implement `CalendarProvider` (`lib/calendar.ts`) with `freebusy.query` + `events.insert`; swap the `calendar` export.
- **Supabase**: sandbox state (events, round-robin counts) is in server memory (`globalThis`), so it resets on restart and isn't shared across Vercel serverless instances. Move it to a table.
- Hosts, hours and time zone live in `lib/config.ts`.

## Telegram booking alerts (`lib/telegram.ts`)
Every booking made through the app, and every nurture lead, sends a Telegram message: name, email, phone, time (in `NOTIFY_TIMEZONE` and the prospect's own zone), host, route and reason, score, service, the six answers, the prospect's key quote, red flags, and the reschedule/cancel links. A strong fit who kept a setter time is flagged for hand-off to Alinka.

| Variable | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | the bot's token from BotFather (secret) |
| `TELEGRAM_CHAT_ID` | your chat id; several ids comma separated |
| `NOTIFY_TIMEZONE` | optional, default `America/New_York` |

Off unless both of the first two are set. A failed or slow send (4 s timeout) is logged and never blocks the booking. Bookings made directly on Calendly's own pages don't go through the app, so they don't alert yet (step 2: Calendly webhook).

### Booker T (the Telegram bot)
Only prospects who come through the Calendly routing form (they arrive with a `submission_uuid`) are tracked. Three alerts per prospect:
- 👀 **New prospect from the routing form**: when they land on `/book`.
- ✅ **Booked** (or ❌ **Not booked: nurture lead**): when the booking step finishes.
- 🚪 **Left without booking**: sent from the browser (`pagehide` beacon) if they close the page first, with the time they picked and the answers so far.

`/api/track` checks each submission with Calendly before alerting (contact details come from Calendly, not the browser), sends each alert once per prospect, and is rate limited. The "left" alert is reliable on desktop; a phone browser killed in the background can skip it. A database plus a scheduled check would make it certain.

### Chatting with Booker T (`lib/booker.ts`, `app/api/telegram`)
Message the bot on Telegram: "who filled the form today?", "who didn't book this week?", "what's booked with Alinka tomorrow?". It answers from Calendly (routing form submissions and scheduled events) with Claude Sonnet 5.5, read only, and only replies to the chat ids in `TELEGRAM_CHAT_ID`.
- Connect it once by opening `/api/telegram/setup` (registers the webhook with a secret derived from the bot token, and checks Calendly access).
- Optional env: `CALENDLY_ORGANIZATION`, `CALENDLY_ROUTING_FORM` (URIs) or `CALENDLY_ROUTING_FORM_NAME` (default "Setter"). Without them it looks them up.
- `/reset` clears the conversation.
