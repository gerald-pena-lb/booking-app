"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { parseName } from "@/lib/names";
import { CHOICE_QUESTIONS, VISION_MAX, VISION_PROMPT } from "@/lib/questions";

type Result = { host: string; hostEmail: string; service: { name: string; blurb: string }; log: string[] };
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD in viewer's tz
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtFull = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "full", timeStyle: "short" });
const TOTAL = CHOICE_QUESTIONS.length + 1; // + the open "vision" question

export default function BookingFlow() {
  const sp = useSearchParams();
  const fromUrl = parseName((k) => sp.get(k));
  const [typed, setTyped] = useState({ first: "", last: "" });
  const first = fromUrl.first || typed.first;
  const last = fromUrl.last || typed.last;
  const hasName = first.trim() && (last.trim() || fromUrl.first);

  const [step, setStep] = useState<"calendar" | "questions" | "done">("calendar");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [qi, setQi] = useState(0); // question index; CHOICE_QUESTIONS.length = vision
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [vision, setVision] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const loadSlots = () =>
    fetch("/api/availability").then((r) => r.json()).then((d) => { setSlots(d.slots); setDay((cur) => cur ?? (d.slots[0] ? dayKey(d.slots[0]) : null)); });
  useEffect(() => { loadSlots(); }, []);

  const days = useMemo(() => [...new Set((slots ?? []).map(dayKey))], [slots]);
  const daySlots = (slots ?? []).filter((s) => dayKey(s) === day);

  async function book(a = answers) {
    setBusy(true); setError(null);
    const res = await fetch("/api/book", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: first, lastName: last, slot, answers: a, vision }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Something went wrong"); setStep("calendar"); setSlot(null); loadSlots(); return; }
    setResult(data); setStep("done");
  }

  if (!hasName) {
    // No usable name in the URL: ask for it right here instead of dead-ending.
    return (
      <form className="card" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); setTyped({ first: String(d.get("f")).trim(), last: String(d.get("l")).trim() }); }}>
        <h1>Before we start</h1>
        <p className="muted">Tell us who you are, then pick a time.</p>
        <label htmlFor="f">First name</label>
        <input id="f" name="f" type="text" required autoComplete="given-name" />
        <label htmlFor="l">Last name</label>
        <input id="l" name="l" type="text" required autoComplete="family-name" />
        <div className="row"><button className="primary">Continue</button></div>
      </form>
    );
  }

  const q = CHOICE_QUESTIONS[qi]; // undefined on the vision step
  const prev = qi > 0 ? CHOICE_QUESTIONS[qi - 1] : null;
  const echo = prev ? prev.options.find((o) => o.id === answers[prev.id])?.echo : "";

  return (
    <div className="card">
      <div className="steps">
        <span>{step === "calendar" ? <b>1 Pick a time</b> : "1 Pick a time"}</span>›
        <span>{step === "questions" ? <b>2 Get to know you</b> : "2 Get to know you"}</span>›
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
          <div className="bar"><div style={{ width: `${((qi + 1) / TOTAL) * 100}%` }} /></div>
          <p className="muted" style={{ fontSize: 13, margin: "8px 0 0" }}>
            {q ? q.stage : "One last thing"} · {qi + 1} of {TOTAL}
          </p>
          {echo && <p className="echo">{echo}</p>}

          {q ? (
            <>
              <h1>{q.prompt.replace("{first}", first)}</h1>
              {q.hint && <p className="muted">{q.hint}</p>}
              <div className="opts">
                {q.options.map((o) => (
                  <button key={o.id} className={`opt ${answers[q.id] === o.id ? "on" : ""}`}
                    onClick={() => { setAnswers((a) => ({ ...a, [q.id]: o.id })); setQi(qi + 1); }}>
                    {o.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h1>{VISION_PROMPT}</h1>
              <textarea value={vision} maxLength={VISION_MAX} rows={4} placeholder="In your own words (optional)" onChange={(e) => setVision(e.target.value)} />
            </>
          )}

          <div className="row">
            <button onClick={() => (qi === 0 ? setStep("calendar") : setQi(qi - 1))}>Back</button>
            {!q && <button className="primary" disabled={busy} onClick={() => book()}>{busy ? "Booking…" : "Confirm booking"}</button>}
            {q && answers[q.id] && <button onClick={() => setQi(qi + 1)}>Next</button>}
            <button className="link" disabled={busy} onClick={() => book()}>Skip the rest and just book</button>
          </div>
        </>
      )}

      {step === "done" && result && slot && (
        <>
          <h1 className="ok">Thank you {first}.</h1>
          <p>Your meeting with <b>{result.host}</b> is on <b>{fmtFull(slot)}</b>.</p>
          <p>Based on what you shared, we&apos;ll explore <b>{result.service.name}</b>. <span className="muted">{result.service.blurb}</span></p>
          <p className="muted">An invite is on its way. The event was added to {result.hostEmail}&apos;s sandbox calendar.</p>
          <details>
            <summary>Presenter view (internal: hide when showing a prospect)</summary>
            <pre className="log">{result.log.join("\n")}</pre>
          </details>
          <div className="row"><a href="/sandbox">View sandbox calendars</a></div>
        </>
      )}
    </div>
  );
}
