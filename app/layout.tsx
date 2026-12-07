import "./globals.css";
import type { ReactNode } from "react";
import { calendarMode } from "@/lib/scheduler-env";

export const dynamic = "force-dynamic"; // the footer depends on server settings

export const metadata = { title: "Book a call", description: "Booking link with routing (sandbox)" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>{children}</main>
        {calendarMode() === "sandbox" && (
          <footer>Sandbox mode: calendars are in-memory, no real calendar data is touched. · <a href="/sandbox">View sandbox calendars</a></footer>
        )}
      </body>
    </html>
  );
}
