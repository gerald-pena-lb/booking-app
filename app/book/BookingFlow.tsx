"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { QUESTIONS, type Answer, type Answers } from "@/lib/config";

type Result = { host: string; hostEmail: string; log: string[]; event: { start: number } };
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD in viewer's tz
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtFull = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "full", timeStyle: "short" });

export default function BookingFlow() {
  const sp = useSearchParams();
  const [first, setFirst] = useState(sp.get("first_name") ?? "");
  const [last, setLast] = useState(sp.get("last_name") ?? "");
  const hasName = first.trim() && last.trim();

  const [step, setStep] = useState<"calendar" | "questions" | "done">("calendar");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const loadSlots = () =>
    fetch("/api/availability").then((r) => r.json()).then((d) => { setSlots(d.slots); setDay((cur) => cur ?? (d.slots[0] ? dayKey(d.slots[0]) : null)); });
  useEffect(() => { loadSlots(); }, []);

  const days = useMemo(() => [...new Set((slots ?? []).map(dayKey))], [slots]);
  const daySlots = (slots ?? []).filter((s) => dayKey(s) === day);

  async function book() {
    setBusy(true); setError(null);
    const res = await fetch("/api/book", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: first, lastName: last, slot, answers }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Something went wrong"); setStep("calendar"); setSlot(null); loadSlots(); return; }
    setResult(data); setStep("done");
  }

  if (!hasName) {
    return (
      <div className="card">
        <h1>Almost there</h1>
        <p className="muted">We need your name first. <a href="/">Start here</a>.</p>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="steps">
        <span>{step === "calendar" ? <b>1 Pick a time</b> : "1 Pick a time"}</span>›
        <span>{step === "questions" ? <b>2 Questions</b> : "2 Questions"}</span>›
        <span>{step === "done" ? <b>3 Confirmed</b> : "3 Confirmed"}</span>
      </div>

      {step === "calendar" && (
        <>
          <h1>Hi {first}, pick a time</h1>
          <p className="muted">Times shown in your local time zone.</p>
          {error && <p style={{ color: "crimson" }}>{error}</p>}
          {slots === null ? <p>Loading availability…</p> : (
            <>
              <div className="days">
                {days.map((d) => (
                  <button key={d} className={`day ${d === day ? "sel" : ""}`} onClick={() => { setDay(d); setSlot(null); }}>
                    {new Date(d + "T12:00").toLocaleDateString([], { weekday: "short" })}<br />
                    {new Date(d + "T12:00").toLocaleDateString([], { month: "short", day: "numeric" })}
                  </button>
                ))}
              </div>
              <div className="slots">
                {daySlots.map((s) => (
                  <button key={s} className={`slot ${s === slot ? "sel" : ""}`} onClick={() => setSlot(s)}>{fmtTime(s)}</button>
                ))}
              </div>
            </>
          )}
          <div className="row"><button className="primary" disabled={!slot} onClick={() => setStep("questions")}>Next</button></div>
        </>
      )}

      {step === "questions" && slot && (
        <>
          <h1>A few quick questions</h1>
          <p className="muted">{fmtFull(slot)} · all optional</p>
          {QUESTIONS.map((q) => (
            <div className="q" key={q.id}>
              <span>{q.label}</span>
              <span className="yn">
                {(["y", "n"] as Answer[]).map((v) => (
                  <button key={v} className={answers[q.id] === v ? "on" : ""} aria-pressed={answers[q.id] === v}
                    onClick={() => setAnswers((a) => (a[q.id] === v ? { ...a, [q.id]: undefined } : { ...a, [q.id]: v }))}>
                    {v.toUpperCase()}
                  </button>
                ))}
              </span>
            </div>
          ))}
          <div className="row">
            <button onClick={() => setStep("calendar")}>Back</button>
            <button className="primary" disabled={busy} onClick={book}>{busy ? "Booking…" : "Confirm booking"}</button>
          </div>
        </>
      )}

      {step === "done" && result && slot && (
        <>
          <h1 className="ok">You&apos;re booked ✓</h1>
          <p>{first} {last}, you&apos;re meeting <b>{result.host}</b> on {fmtFull(slot)}.</p>
          <p className="muted">A calendar invite goes to {first}; the event was added to {result.hostEmail}&apos;s sandbox calendar.</p>
          <h2>How routing decided (demo log)</h2>
          <pre className="log">{result.log.join("\n")}</pre>
          <div className="row"><a href="/sandbox">View sandbox calendars</a></div>
        </>
      )}
    </div>
  );
}
