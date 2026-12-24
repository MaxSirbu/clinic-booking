import type { AppointmentView } from "../../server/src/schemas.ts";
import { useClinic } from "./queries.ts";

// A local date is a plain "YYYY-MM-DD" text. Working with it in UTC avoids surprises
// on the days when the clocks change.
const atNoon = (date: string) => new Date(`${date}T12:00:00Z`);

export function addDays(date: string, days: number): string {
  const result = atNoon(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("ro-RO", { ...options, timeZone: "UTC" }).format(atNoon(date));

/** Everything is shown in the clinic's time, even if the patient is abroad. */
export function useFormat() {
  const { timeZone, currency } = useClinic();

  const dateOf = (instant: string | Date) =>
    new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone }).format(new Date(instant));
  const time = (instant: string) =>
    new Intl.DateTimeFormat("ro-RO", { timeStyle: "short", timeZone }).format(new Date(instant));
  const day = (instant: string) =>
    formatDate(dateOf(instant), { weekday: "long", day: "numeric", month: "long" });

  return {
    today: () => dateOf(new Date()),
    dateOf,
    time,
    day,
    hourOf: (instant: string) => Number(time(instant).slice(0, 2)),
    money: (cents: number) =>
      `${new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 }).format(cents / 100)} ${
        currency === "MDL" || currency === "RON" ? "lei" : currency
      }`,
  };
}

export const STATUS: Record<AppointmentView["status"], string> = {
  awaiting_payment: "Așteaptă plata",
  confirmed: "Confirmată",
  completed: "Încheiată",
  no_show: "Neprezentat",
  cancelled: "Anulată",
  expired: "Expirată",
};

/** "un minut", "50 de minute": Romanian adds "de" from 20 up. */
export function minutes(count: number): string {
  const rest = count % 100;
  return `${count} ${count >= 20 && (rest === 0 || rest >= 20) ? "de " : ""}minute`;
}
