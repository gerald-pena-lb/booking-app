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

## Two calendars (`lib/booking.ts`, unit-tested)
| Prospect | Chosen time | What happens |
|---|---|---|
| Ready for Alinka | Alinka is free | Booked with Alinka |
| Ready for Alinka | Only the round robin is free | **Nothing is booked yet.** They see: "Okay. Just a moment ago you were automatically scheduled with [setter] on [time], but based on what you shared, it looks like this is a good fit to talk to our co-founder directly. You can keep your time with our publishing consultant and get sent to Alinka eventually, or you can book your time with Alinka here." with Alinka's open times. |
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
