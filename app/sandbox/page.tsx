import { calendar } from "@/lib/calendar";
import { HOSTS } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function Sandbox() {
  const events = (await calendar.listEvents()).filter((e) => !e.id.startsWith("seed_"));
  const fmt = (n: number) => new Date(n).toLocaleString("en-GB", { timeZone: "Asia/Dubai", dateStyle: "medium", timeStyle: "short" });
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
                {mine.map((e) => <tr key={e.id}><td>{fmt(e.start)}</td><td>{e.title}</td><td className="muted">{e.routedBy}{e.score !== undefined ? ` · score ${e.score}` : ""}{e.notes ? ` · "${e.notes}"` : ""}</td></tr>)}
              </tbody></table>
            )}
          </section>
        );
      })}
      <div className="row"><a href="/">Back to booking form</a></div>
    </div>
  );
}
