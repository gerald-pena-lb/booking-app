"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseName } from "@/lib/names";
import { CHOICE_QUESTIONS } from "@/lib/questions";

type Result = { kind: "booked" | "nurture"; host?: string; hostEmail?: string; message: string; output: string; log: string[] };
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD in viewer's tz
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtFull = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "full", timeStyle: "short" });
type Turn = { role: "user" | "assistant"; content: string };

export default function BookingFlow() {
  const sp = useSearchParams();
  const fromUrl = parseName((k) => sp.get(k));
  const [typed, setTyped] = useState({ first: "", last: "" });
  const first = fromUrl.first || typed.first;
  const last = fromUrl.last || typed.last;
  const hasName = first.trim() && (last.trim() || fromUrl.first);

  const [step, setStep] = useState<"calendar" | "chat" | "done">("calendar");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [chat, setChat] = useState<Turn[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [chatDone, setChatDone] = useState(false);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const loadSlots = () =>
    fetch("/api/availability").then((r) => r.json()).then((d) => { setSlots(d.slots); setDay((cur) => cur ?? (d.slots[0] ? dayKey(d.slots[0]) : null)); });
  useEffect(() => { loadSlots(); }, []);

  async function talk(history: Turn[], a = answers, n = notes) {
    setThinking(true); setChatError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: first, messages: history, answers: a, notes: n }),
      });
      const data = await res.json();
      if (data.error === "refused") { setThinking(false); book(a, n.q2 ?? ""); return; }
      if (!res.ok) { setChatError(data.message ?? "Something went wrong with the chat."); setThinking(false); return; }
      setChat([...history, { role: "assistant", content: data.reply }]);
      setAnswers(data.answers); setNotes(data.notes); setChatDone(data.done);
      setThinking(false);
      if (data.done) setTimeout(() => book(data.answers, data.notes.q2 ?? ""), 1200);
    } catch {
      setChatError("Connection problem. Please try again."); setThinking(false);
    }
  }

  // Open the chat the first time the step is shown (the model writes the greeting).
  useEffect(() => {
    if (step === "chat" && chat.length === 0 && !thinking && !chatError) talk([]);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [chat, thinking]);

  function send() {
    const text = input.trim();
    if (!text || thinking || busy || chatDone) return;
    const history: Turn[] = [...chat, { role: "user", content: text }];
    setChat(history); setInput("");
    talk(history);
  }

  const days = useMemo(() => [...new Set((slots ?? []).map(dayKey))], [slots]);
  const daySlots = (slots ?? []).filter((s) => dayKey(s) === day);

  async function book(a = answers, d = notes.q2 ?? "") {
    setBusy(true); setError(null);
    const res = await fetch("/api/book", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: first, lastName: last, slot, answers: a, detail: d }),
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

  return (
    <div className="card">
      <div className="steps">
        <span>{step === "calendar" ? <b>1 Pick a time</b> : "1 Pick a time"}</span>›
        <span>{step === "chat" ? <b>2 Quick chat</b> : "2 Quick chat"}</span>›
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
          <div className="row"><button className="primary" disabled={!slot} onClick={() => (chatDone ? book() : setStep("chat"))}>Next</button></div>
        </>
      )}

      {step === "chat" && slot && (
        <>
          <h1>Quick chat</h1>
          <p className="muted">A few questions so we put you with the right person. {fmtFull(slot)}</p>
          <div className="chat" aria-live="polite">
            {chat.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>{m.content}</div>
            ))}
            {(thinking || busy) && <div className="msg assistant typing">{busy ? "Booking your call…" : "Typing…"}</div>}
            <div ref={endRef} />
          </div>
          {chatError && (
            <p style={{ color: "crimson" }}>
              {chatError} <button className="link" onClick={() => talk(chat)}>Try again</button>
            </p>
          )}
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input type="text" value={input} maxLength={800} disabled={thinking || busy || chatDone} placeholder="Type your answer…"
              onChange={(e) => setInput(e.target.value)} autoFocus />
            <button className="primary" disabled={!input.trim() || thinking || busy || chatDone}>Send</button>
          </form>
          <div className="row">
            <button disabled={busy} onClick={() => setStep("calendar")}>Back</button>
            <button className="link" disabled={busy || thinking} onClick={() => book()}>Skip the chat and just book</button>
          </div>
          <details>
            <summary>Presenter view (internal: hide when showing a prospect)</summary>
            <pre className="log">{CHOICE_QUESTIONS.map((q) => {
              const o = q.options.find((x) => x.id === answers[q.id]);
              return `${q.id.toUpperCase()}: ${o ? `${o.id}) ${o.label}` : "-"}${notes[q.id] ? `\n    "${notes[q.id]}"` : ""}`;
            }).join("\n")}</pre>
          </details>
        </>
      )}

      {step === "done" && result && (
        <>
          <h1 className="ok">Thank you {first}.</h1>
          {result.kind === "booked" && slot && <p>Your meeting with <b>{result.host}</b> is on <b>{fmtFull(slot)}</b>.</p>}
          <p>{result.message}</p>
          <details>
            <summary>Presenter view (internal: hide when showing a prospect)</summary>
            <pre className="log">{result.output}</pre>
            <pre className="log">{result.log.join("\n")}</pre>
          </details>
          <div className="row"><a href="/sandbox">View sandbox calendars</a></div>
        </>
      )}
    </div>
  );
}
