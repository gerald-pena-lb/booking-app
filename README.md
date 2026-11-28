# booking-app

Calendly-style booking link with routing. Next.js (App Router) on Vercel. Sandbox calendars for now; Supabase later.

## Flow
1. Calendly redirects to `/` or `/book` with the prospect's name (`invitee_first_name`, `invitee_last_name`, `invitee_full_name`, `first_name`, `last_name`, `name`). The name is carried through.
2. `/book` – calendar: pick a day and time.
3. Six intake questions, one per screen (Q2 also takes a short free-text answer). "Skip the rest and just book" is always available.
4. Thank-you page: "Thank you [first name]. Your meeting with [host] is on [time]." plus the route-specific closing message. A collapsed **Presenter view** shows the internal output block and routing log.
5. `/sandbox` – events per host (with intake notes) and the nurture list.

## Logic (from the intake spec)
- Questions + options: `lib/questions.ts` (client-safe). Points: `lib/scoring.ts` (server only). Max 12.
- Service matching, routing, output block: `lib/routing.ts` (unit-tested: `npm test`).
- **Direct to Alinka** only if ALL hold: score ≥ 9, Q5 = a/b, Q4 = a/b, Q6 = b/c. Otherwise **setter** (Alain / Luis). Unclear, contradictory or unfinished answers go to a setter.
- **Nurture** (no call booked): Q3 = a AND Q6 = a AND Q4 = d. Logged on the nurture list.
- **Setter round robin:** the setter who did not get the last setter booking, or the other if they're busy at the chosen time.

## Where this differs from the spec (form vs. conversation)
- Free-text mapping and follow-ups don't exist in a form: options are buttons. Q2 "specific, measurable" = the prospect's own words contain a number; otherwise 1 point; "Not sure yet" = 0.
- The prospect picks the time first, so the setter "48-hour slot" rule becomes "free at the chosen time". If Alinka isn't free at that time, a ready prospect is asked to pick another time (they are not downgraded to a setter).
- Service-matching combinations the spec doesn't cover use fallbacks (see `matchService`); "contradictory" = no business (Q3 = a) with Q2 = d or Q6 = c.
- **Q6 price bands are placeholders** (`PRICE_BANDS` in `lib/questions.ts`): replace with the real ranges.

## Run
```bash
npm install
npm run dev     # http://localhost:3000
npm test        # routing unit tests
```
Deploy: import the repo in Vercel (`vercel.json` is included; no env vars needed).

## Next steps
- **Google Calendar**: implement `CalendarProvider` (`lib/calendar.ts`) with `freebusy.query` + `events.insert`; swap the `calendar` export.
- **Supabase**: sandbox state (events, round-robin counts) is in server memory (`globalThis`), so it resets on restart and isn't shared across Vercel serverless instances. Move it to a table.
- Hosts, hours and time zone live in `lib/config.ts`.
