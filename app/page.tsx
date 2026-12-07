"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { parseEmail, parseName } from "@/lib/names";

/** Step 0: intake form. If a name already arrives in the URL (e.g. from Calendly), skip straight to /book. */
function Intake() {
  const router = useRouter();
  const sp = useSearchParams();
  const incoming = parseName((k) => sp.get(k));
  const incomingEmail = parseEmail((k) => sp.get(k));
  const forwarding = Boolean(incoming.first);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const ok = first.trim() && last.trim();

  useEffect(() => {
    if (!incoming.first) return;
    // Keep every incoming param (Calendly's submission_uuid, phone, ...) and add the parsed name.
    const q = new URLSearchParams(sp.toString());
    q.set("first_name", incoming.first);
    q.set("last_name", incoming.last);
    if (incomingEmail) q.set("email", incomingEmail);
    router.replace(`/book?${q}`);
  }, [incoming.first, incoming.last, incomingEmail, router, sp]);

  if (forwarding) return <div className="card">One moment…</div>;
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        router.push(`/book?${new URLSearchParams({ first_name: first.trim(), last_name: last.trim() })}`);
      }}
    >
      <h1>Book a call</h1>
      <p className="muted">Tell us who you are, then pick a time.</p>
      <label htmlFor="f">First name</label>
      <input id="f" type="text" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" />
      <label htmlFor="l">Last name</label>
      <input id="l" type="text" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" />
      <div className="row"><button className="primary" disabled={!ok}>Continue</button></div>
    </form>
  );
}

export default function Home() {
  return <Suspense fallback={<div className="card">Loading…</div>}><Intake /></Suspense>;
}
