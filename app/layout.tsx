import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Book a call", description: "Booking link with routing (sandbox)" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>{children}</main>
        <footer>Sandbox mode: calendars are in-memory, no real Google data is touched. · <a href="/sandbox">View sandbox calendars</a></footer>
      </body>
    </html>
  );
}
