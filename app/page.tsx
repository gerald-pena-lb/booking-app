"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Step 0: the intake form. Submitting redirects to the booking link with name query params. */
export default function Home() {
  const router = useRouter();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const ok = first.trim() && last.trim();
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const q = new URLSearchParams({ first_name: first.trim(), last_name: last.trim() });
        router.push(`/book?${q}`);
      }}
    >
      <h1>Book a call</h1>
      <p className="muted">Tell us who you are, then pick a time.</p>
      <label htmlFor="f">First name</label>
      <input id="f" type="text" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" />
      <label htmlFor="l">Last name</label>
      <input id="l" type="text" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" />
      <div className="row"><button className="primary" disabled={!ok}>Continue</button></div>
      <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
        Direct link format: <code>/book?first_name=Ada&amp;last_name=Lovelace</code> (skips this form)
      </p>
    </form>
  );
}
