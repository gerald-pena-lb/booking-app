# booking-app

Calendly-style booking link with routing. Next.js (App Router) on Vercel. Sandbox calendars for now; Supabase later.

## Flow
1. `/` – name form (first/last). Submitting redirects to `/book?first_name=…&last_name=…`. You can also link straight to that URL.
2. `/book` – calendar: pick a day and time.
3. Questions (all optional, Y/N): *Who are you? Where are you? When are you?*
4. Routing → confirmation (shows a log of how the host was chosen).
5. `/sandbox` – see the events created on each host's fake calendar.

## Routing (`lib/routing.ts`)
- 3 × Y → **Alinka**
- anything else (any N, or any unanswered) → round robin **Alain / Luis** (fewest bookings first, skips whoever is busy)
- If Alinka is busy at the chosen time, falls back to round robin.

## Run
```bash
npm install
npm run dev     # http://localhost:3000
npm test        # routing unit tests
```
Deploy: import the repo in Vercel (no env vars needed).

## Next steps
- **Google Calendar**: implement `CalendarProvider` (`lib/calendar.ts`) with `freebusy.query` + `events.insert`; swap the `calendar` export.
- **Supabase**: sandbox state (events, round-robin counts) is in server memory (`globalThis`), so it resets on restart and isn't shared across Vercel serverless instances. Move it to a table.
- Config (hosts, hours, time zone, questions) lives in `lib/config.ts`.
