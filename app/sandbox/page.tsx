import { calendar } from "@/lib/calendar";
import { HOSTS } from "@/lib/config";
import { leads } from "@/lib/leads";
import { calendarMode } from "@/lib/scheduler-env";

export const dynamic = "force-dynamic";

export default async function Sandbox() {
  const events = (await calendar.listEvents()).filter((e) => !e.id.startsWith("seed_"));
  const fmt = (n: number) => new Date(n).toLocaleString("en-GB", { timeZone: "Asia/Dubai", dateStyle: "medium", timeStyle: "short" });
  const nurture = leads();
  if (calendarMode() === "calendly") {
    return (
      <div className="card">
        <h1>Calendly mode</h1>
        <p className="muted">Bookings are made in Calendly, so see them there. Only prospects routed to nurture (no call booked) are listed here, and the list resets when the server restarts.</p>
        {nurture.length === 0 ? <p className="muted">Nobody yet.</p> : (
          <table><tbody>
            {nurture.map((l, i) => <tr key={i}><td>{fmt(l.at)}</td><td>{l.name}<details><summary>Intake notes</summary><pre className="log">{l.output}</pre></details></td></tr>)}
          </tbody></table>
        )}
        <div className="row"><a href="/">Back to booking form</a></div>
      </div>
    );
  }
  return (
    <div className="card">
      <h1>Sandbox calendars</h1>
      <p className="muted">Bookings made through the link, per host (Dubai time). Seeded &quot;busy&quot; blocks are hidden. Resets when the server restarts.</p>
      {(Object.keys(HOSTS) as (keyof typeof HOSTS)[]).map((h) => {
        const mine = events.filter((e) => e.host === h);
        return (
          <section key={h}>
            <h2>{HOSTS[h].name} <span className="muted" style={{ fontWeight: 400, fontSize: 14 }}>{HOSTS[h].email}</span></h2>
            {mine.length === 0 ? <p className="muted">No bookings yet.</p> : (
              <table><tbody>
                {mine.map((e) => (
                  <tr key={e.id}>
                    <td>{fmt(e.start)}</td>
                    <td>{e.title}<details><summary>Intake notes</summary><pre className="log">{e.notes}</pre></details></td>
                    <td className="muted">{e.routedBy} · {e.score}/12</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </section>
        );
      })}
      <section>
        <h2>Nurture list <span className="muted" style={{ fontWeight: 400, fontSize: 14 }}>no call booked</span></h2>
        {nurture.length === 0 ? <p className="muted">Nobody yet.</p> : (
          <table><tbody>
            {nurture.map((l, i) => <tr key={i}><td>{fmt(l.at)}</td><td>{l.name}<details><summary>Intake notes</summary><pre className="log">{l.output}</pre></details></td></tr>)}
          </tbody></table>
        )}
      </section>
      <div className="row"><a href="/">Back to booking form</a></div>
    </div>
  );
}
