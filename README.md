# booking-app

Calendly-style booking link with routing. Next.js (App Router) on Vercel. Sandbox calendars for now; Supabase later.

## Flow
1. `/` – name form (first/last). Submitting redirects to `/book?first_name=…&last_name=…`. You can also link straight to that URL.
2. `/book` – calendar: pick a day and time.
3. Guided questions, one per screen (NEPQ-style: situation → problem → what they've tried → cost of inaction → commitment), then an optional open "picture it a year from now" answer. A reflective line follows each answer. "Skip the rest and just book" is always available.
4. Confirmation names the service we'll explore. A collapsed **Presenter view** shows the routing log (hide it when showing a prospect).
5. `/sandbox` – events created on each host's fake calendar, with route, score and the prospect's own words.

## Services (placeholder copy, `lib/questions.ts`)
- **The Signature Book Program** – book + ghostwriting goals
- **The Authority Brand Program** – branding + writing goals
- **Discovery Call** – if the goal question wasn't answered

## Routing (`lib/routing.ts`, weights in server-only `lib/scoring.ts`)
Each answer carries hidden points. Two questions double as subtle budget signals: *what have you tried* (prior paid help) and *how did you decide on your last investment*.
- **Ready** → **Alinka**: all 7 questions answered, score ≥ 12/18, budget signal ≥ 4/6, and a timeline other than "just exploring".
- **Not ready**, or **didn't finish** → round robin **Alain / Luis** (fewest bookings first, skips whoever is busy).
- If Alinka is busy at the chosen time, falls back to round robin.
Tune the bars in `THRESHOLDS` (`lib/scoring.ts`).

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
- Config (hosts, hours, time zone, questions) lives in `lib/config.ts`.
