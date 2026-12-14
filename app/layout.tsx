import "./globals.css";
import type { ReactNode } from "react";
import { calendarMode } from "@/lib/scheduler-env";

export const dynamic = "force-dynamic"; // the footer depends on server settings

export const metadata = { title: "Book a call | Leaders Brands", description: "Book your call with Leaders Brands" };

const LOGO = "https://images.squarespace-cdn.com/content/v1/668aa3416ad29b6fb099b4e3/d0e2ede0-88cb-47fd-9bcf-75bfc3926eb2/Color+logo+-+no+background.png?format=300w";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap" />
      </head>
      <body>
        <header className="brandbar">
          <div className="brandbar-inner">
            <a href="https://www.leadersbrands.ae" aria-label="Leaders Brands"><img src={LOGO} alt="Leaders Brands" /></a>
            <span className="tag">Where Leaders Become Brands</span>
          </div>
        </header>
        <main>{children}</main>
        {calendarMode() === "sandbox" && (
          <footer>Sandbox mode: calendars are in-memory, no real calendar data is touched. · <a href="/sandbox">View sandbox calendars</a></footer>
        )}
      </body>
    </html>
  );
}
