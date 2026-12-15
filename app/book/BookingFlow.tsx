"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { normalizePhone, parseEmail, parseName, parsePhone } from "@/lib/names";
import { END_MESSAGES } from "@/lib/questions";

type Result = { kind: "booked" | "nurture"; host?: string; hostEmail?: string; cancelUrl?: string; rescheduleUrl?: string; message: string; output: string; log: string[] };
/** Shown instead of booking: either the Alinka offer, or "that time isn't open, pick another". */
type Offer = { mode: "offer" | "reschedule"; slots: string[]; setter?: string | null; originalSlot?: string; message?: string };
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD in viewer's tz
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtFull = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "full", timeStyle: "short" });
type Turn = { role: "user" | "assistant"; content: string };

function SlotPicker({ slots, value, onChange }: { slots: string[]; value: string | null; onChange: (s: string) => void }) {
  const days = useMemo(() => [...new Set(slots.map(dayKey))], [slots]);
  const [picked, setPicked] = useState<string>(() => (value ? dayKey(value) : days[0] ?? ""));
  const day = days.includes(picked) ? picked : days[0];
  return (
    <>
      <div className="days">
        {days.map((d) => (
          <button key={d} className={`day ${d === day ? "sel" : ""}`} onClick={() => setPicked(d)}>
            {new Date(d + "T12:00").toLocaleDateString([], { weekday: "short" })}<br />
            {new Date(d + "T12:00").toLocaleDateString([], { month: "short", day: "numeric" })}
          </button>
        ))}
      </div>
      <div className="slots">
        {slots.filter((s) => dayKey(s) === day).map((s) => (
          <button key={s} className={`slot ${s === value ? "sel" : ""}`} onClick={() => onChange(s)}>{fmtTime(s)}</button>
        ))}
      </div>
    </>
  );
}

export default function BookingFlow() {
  const sp = useSearchParams();
  const fromUrl = parseName((k) => sp.get(k));
  const [typed, setTyped] = useState({ first: "", last: "", email: "", phone: "" });
  // Calendly's routing form redirect sends name, email and submission_uuid; the phone is read back from Calendly.
  const submission = sp.get("submission_uuid") ?? "";
  const [prefill, setPrefill] = useState<{ first: string; last: string; email: string; phone: string } | null>(null);
  const [prefillDone, setPrefillDone] = useState(!submission);
  useEffect(() => {
    if (!submission) return;
    fetch(`/api/prefill?submission=${encodeURIComponent(submission)}`)
      .then((r) => r.json())
      .then((d) => { if (d.found) setPrefill(d); })
      .catch(() => {})
      .finally(() => setPrefillDone(true));
  }, [submission]);
  const first = typed.first || fromUrl.first || prefill?.first || "";
  const last = typed.last || fromUrl.last || prefill?.last || "";
  const email = typed.email || parseEmail((k) => sp.get(k)) || parseEmail((k) => (k === "email" ? prefill?.email ?? null : null));
  const phone = typed.phone || parsePhone((k) => sp.get(k)) || prefill?.phone || "";
  const [phoneError, setPhoneError] = useState(false);
  const [mode, setMode] = useState<"sandbox" | "calendly" | null>(null);
  // Calendly books by email and our event types ask for a phone number. In sandbox mode only a name is needed.
  const needsDetails = !first.trim() || (mode === "calendly" && (!email || !phone));

  const [step, setStep] = useState<"calendar" | "chat" | "offer" | "done">("calendar");
  const [slots, setSlots] = useState<string[] | null>(null);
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
  const [offer, setOffer] = useState<Offer | null>(null);
  const [offerSlot, setOfferSlot] = useState<string | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const loadSlots = () =>
    fetch("/api/availability")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.message ?? "We couldn't load availability.");
        setMode(d.mode); setLoadError(null);
        setSlots((d.slots as { t: string }[]).map((x) => x.t));
      })
      .catch((e: Error) => { setLoadError(e.message); setSlots([]); });
  useEffect(() => { loadSlots(); }, []);

  // Booker T: tell Gerald when a routing form prospect arrives, and if they leave before booking.
  const finishedRef = useRef(false);
  const progressRef = useRef<{ slot: string | null; answers: Record<string, string> }>({ slot: null, answers: {} });
  progressRef.current = { slot, answers };
  useEffect(() => {
    if (!submission || !prefill) return;
    const k = `bt-started-${submission}`;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* private mode */ }
    fetch("/api/track", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "started", submission }) }).catch(() => {});
  }, [submission, prefill]);
  useEffect(() => {
    if (!submission) return;
    const onLeave = () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const { slot: s, answers: a } = progressRef.current;
      navigator.sendBeacon?.("/api/track", new Blob([JSON.stringify({ event: "left", submission, slot: s, answers: a })], { type: "application/json" }));
    };
    window.addEventListener("pagehide", onLeave);
    return () => window.removeEventListener("pagehide", onLeave);
  }, [submission]);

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
  // Scroll only the chat box, never the page, so the page doesn't jump while someone is typing or pasting.
  useEffect(() => {
    const box = endRef.current?.parentElement;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [chat, thinking]);

  function send() {
    const text = input.trim();
    if (!text || thinking || busy || chatDone) return;
    const history: Turn[] = [...chat, { role: "user", content: text }];
    setChat(history); setInput("");
    talk(history);
  }

  async function book(a = answers, d = notes.q2 ?? "", opts: { choice?: "alinka" | "keep"; slot?: string | null } = {}) {
    const when = opts.slot ?? slot;
    setBusy(true); setError(null);
    const res = await fetch("/api/book", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: first, lastName: last, email, phone, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, slot: when, answers: a, detail: d, choice: opts.choice }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setError(data.message ?? (data.error && data.error.length > 12 ? data.error : "Something went wrong. Please pick a time again.")); setStep("calendar"); setSlot(null); loadSlots(); return; }
    if (data.kind === "offer") {
      setOffer({ mode: "offer", slots: data.alinkaSlots, setter: data.setter, originalSlot: data.originalSlot });
      setOfferSlot(null); setStep("offer"); return;
    }
    if (data.kind === "reschedule") {
      setOffer({ mode: "reschedule", slots: data.slots, message: data.message });
      setOfferSlot(null); setStep("offer"); return;
    }
    if (opts.slot) setSlot(opts.slot); // the final time may differ from the first pick
    finishedRef.current = true;
    setResult(data); setStep("done");
  }

  if (!prefillDone) return <div className="card">One moment…</div>;


  if (needsDetails) {
    // Missing name or email in the URL: ask for it right here instead of dead-ending.
    return (
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const p = mode === "calendly" ? normalizePhone(String(d.get("p") ?? "")) : "";
        setPhoneError(mode === "calendly" && !p);
        setTyped({ first: String(d.get("f")).trim(), last: String(d.get("l")).trim(), email: String(d.get("e") ?? "").trim(), phone: p });
      }}>
        <h1>Before we start</h1>
        <p className="muted">Tell us who you are, then pick a time.</p>
        <label htmlFor="f">First name</label>
        <input id="f" name="f" type="text" required defaultValue={first} autoComplete="given-name" />
        <label htmlFor="l">Last name</label>
        <input id="l" name="l" type="text" defaultValue={last} autoComplete="family-name" />
        {mode !== "sandbox" && (
          <>
            <label htmlFor="e">Email</label>
            <input id="e" name="e" type="email" required={mode === "calendly"} defaultValue={email} autoComplete="email" />
          </>
        )}
        {mode === "calendly" && (
          <>
            <label htmlFor="p">Phone number, with country code</label>
            <input id="p" name="p" type="tel" required defaultValue={phone} placeholder="+1 555 123 4567" autoComplete="tel" />
            {phoneError && <p className="muted">Please include your country code, for example +1 for the US or +63 for the Philippines.</p>}
          </>
        )}
        <div className="row"><button className="primary">Continue</button></div>
      </form>
    );
  }

  return (
    <div className="card">
      <div className="steps">
        <span>{step !== "done" ? <b>1 Pick a time</b> : "1 Pick a time"}</span>›
        <span>{step === "done" ? <b>2 Confirmed</b> : "2 Confirmed"}</span>
      </div>

      {step === "calendar" && (
        <>
          <h1>Hi {first}, pick a time</h1>
          <p className="muted">Times shown in your local time zone.</p>
          {error && <p style={{ color: "crimson" }}>{error}</p>}
          {slots === null ? <p>Loading availability…</p> : loadError ? (
            <p style={{ color: "crimson" }}>{loadError} <button className="link" onClick={() => { setSlots(null); loadSlots(); }}>Try again</button></p>
          ) : <SlotPicker slots={slots} value={slot} onChange={setSlot} />}
          <div className="row"><button className="primary" disabled={!slot} onClick={() => (chatDone ? book() : setStep("chat"))}>Next</button></div>
        </>
      )}

      {step === "chat" && slot && (
        <>
          <p className="muted">A few questions so we put you with the right person. {fmtFull(slot)}</p>
          <div className={`orb-wrap${thinking || busy ? " thinking" : ""}`} aria-hidden="true"><div className="orb" /></div>
          <p className="orb-label muted" aria-live="polite">{busy ? "Booking your call…" : thinking ? "Thinking…" : chatDone ? "" : "Your turn"}</p>
          <div className="chat" aria-live="polite">
            {chat.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>{m.content}</div>
            ))}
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
        </>
      )}

      {step === "offer" && offer && (
        <>
          {offer.mode === "offer" && offer.originalSlot ? (
            <>
              <h1>One more thing, {first}</h1>
              <p>{END_MESSAGES.offer(offer.setter ?? null, fmtFull(offer.originalSlot))}</p>
              <h2>Alinka&apos;s availability</h2>
              <SlotPicker slots={offer.slots} value={offerSlot} onChange={setOfferSlot} />
              <div className="row">
                <button className="primary" disabled={!offerSlot || busy} onClick={() => book(answers, notes.q2 ?? "", { choice: "alinka", slot: offerSlot })}>
                  {busy ? "Booking…" : offerSlot ? `Book with Alinka · ${fmtFull(offerSlot)}` : "Book with Alinka"}
                </button>
                <button disabled={busy} onClick={() => book(answers, notes.q2 ?? "", { choice: "keep", slot: offer.originalSlot })}>
                  Keep my time{offer.setter ? ` with ${offer.setter}` : ""}
                </button>
              </div>
            </>
          ) : (
            <>
              <h1>Pick another time</h1>
              <p>{offer.message}</p>
              <SlotPicker slots={offer.slots} value={offerSlot} onChange={setOfferSlot} />
              <div className="row">
                <button className="primary" disabled={!offerSlot || busy} onClick={() => book(answers, notes.q2 ?? "", { slot: offerSlot })}>
                  {busy ? "Booking…" : "Book this time"}
                </button>
              </div>
            </>
          )}
        </>
      )}

      {step === "done" && result && (
        <>
          <h1 className="ok">Thank you {first}.</h1>
          {result.kind === "booked" && slot && <p>Your meeting with <b>{result.host}</b> is on <b>{fmtFull(slot)}</b>.</p>}
          <p>{result.message}</p>
          {result.kind === "booked" && result.rescheduleUrl && (
            <p className="muted">A calendar invite is on its way to {email}. Need to change it? <a href={result.rescheduleUrl}>Reschedule</a> or <a href={result.cancelUrl}>cancel</a>.</p>
          )}
          {mode === "sandbox" && <div className="row"><a href="/sandbox">View sandbox calendars</a></div>}
        </>
      )}
    </div>
  );
}
