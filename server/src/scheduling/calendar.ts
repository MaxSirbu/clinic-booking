import type { Db } from "../db/pool.ts";
import { notFound } from "../errors.ts";

export type CalendarEvent = {
  uid: string;
  startsAt: string;
  endsAt: string;
  title: string;
  address: string;
  url: string;
};

const stamp = (date: string | Date) =>
  new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
const clean = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** The format wants lines of at most 75 bytes. A longer one goes on after a space. */
function fold(line: string) {
  const parts: string[] = [];
  let part = "";
  for (const letter of line) {
    if (Buffer.byteLength(part + letter) > 74) {
      parts.push(part);
      part = "";
    }
    part += letter;
  }
  return [...parts, part].join("\r\n ");
}

/** An iCalendar file, which Google Calendar, Outlook and phones can read. */
export function writeCalendar(name: string, events: CalendarEvent[], now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Clinic Booking//EN",
    `X-WR-CALNAME:${clean(name)}`,
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(event.startsAt)}`,
      `DTEND:${stamp(event.endsAt)}`,
      `SUMMARY:${clean(event.title)}`,
      ...(event.address ? [`LOCATION:${clean(event.address)}`] : []),
      `URL:${event.url}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** What a specialist's calendar app shows. No names of patients: it leaves our server. */
export async function readFeed(db: Db, key: string, now: Date) {
  const owner = await db.query<{ id: number; name: string; address: string }>(
    `SELECT sp.id, u.full_name AS name, sp.address FROM specialists sp
     JOIN users u ON u.id = sp.user_id WHERE sp.calendar_key = $1 AND sp.active`,
    [key],
  );
  const specialist = owner.rows[0];
  if (!specialist)
    throw notFound({ en: "This calendar does not exist.", ro: "Calendarul nu există." });
  const events = await db.query<{ id: number; startsAt: string; endsAt: string; service: string }>(
    `SELECT a.id, a.starts_at AS "startsAt", a.ends_at AS "endsAt", sv.name AS service
     FROM appointments a JOIN services sv ON sv.id = a.service_id
     WHERE a.specialist_id = $1 AND a.status NOT IN ('cancelled', 'expired')
       AND a.starts_at > $2::timestamptz - interval '30 days' ORDER BY a.starts_at`,
    [specialist.id, now],
  );
  return { specialist, events: events.rows };
}
