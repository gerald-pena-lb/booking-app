/** Pull a prospect's name out of query params. Handles Calendly's redirect params and common aliases. */
const FIRST = ["first_name", "firstName", "firstname", "invitee_first_name", "fname"];
const LAST = ["last_name", "lastName", "lastname", "invitee_last_name", "lname"];
const FULL = ["invitee_full_name", "full_name", "fullName", "name"];

export function parseName(get: (key: string) => string | null): { first: string; last: string } {
  const pick = (keys: string[]) => keys.map((k) => (get(k) ?? "").trim()).find(Boolean) ?? "";
  let first = pick(FIRST);
  let last = pick(LAST);
  const full = pick(FULL);
  if (full && (!first || !last)) {
    const parts = full.split(/\s+/);
    if (!first) first = parts[0];
    if (!last) last = parts.slice(1).join(" ");
  }
  return { first, last };
}

const EMAIL_KEYS = ["email", "invitee_email", "Email", "e_mail"];
/** The prospect's email from query params (Calendly's redirect sends `invitee_email`), or "" if absent or malformed. */
export function parseEmail(get: (key: string) => string | null): string {
  const v = EMAIL_KEYS.map((k) => (get(k) ?? "").trim()).find(Boolean) ?? "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : "";
}
