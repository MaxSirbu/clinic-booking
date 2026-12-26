import { useLanguage } from "./language.ts";
import { useClinic } from "./queries.ts";

// A local date is a plain "YYYY-MM-DD" text. Working with it in UTC avoids surprises
// on the days when the clocks change.
const atNoon = (date: string) => new Date(`${date}T12:00:00Z`);

export function addDays(date: string, days: number): string {
  const result = atNoon(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

// British English, for the same order of day and month and the same 24-hour clock.
const LOCALES = { en: "en-GB", ro: "ro-RO" };

/** Everything is shown in the clinic's time, even if the patient is abroad. */
export function useFormat() {
  const { timeZone, currency } = useClinic();
  const locale = LOCALES[useLanguage().language];

  const dateOf = (instant: string | Date) =>
    new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone }).format(new Date(instant));
  const date = (localDate: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(atNoon(localDate));
  const time = (instant: string) =>
    new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone }).format(new Date(instant));
  const day = (instant: string) =>
    date(dateOf(instant), { weekday: "long", day: "numeric", month: "long" });

  return {
    today: () => dateOf(new Date()),
    dateOf,
    date,
    time,
    day,
    shortDate: (instant: string) =>
      date(dateOf(instant), { day: "numeric", month: "short", year: "numeric" }),
    hourOf: (instant: string) => Number(time(instant).slice(0, 2)),
    number: (value: number) => new Intl.NumberFormat(locale).format(value),
    money: (cents: number) =>
      `${new Intl.NumberFormat(locale, { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(cents / 100)} ${
        currency === "MDL" || currency === "RON" ? "lei" : currency
      }`,
  };
}
