import { useState } from "react";
import { addDays, useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useAvailability } from "../queries.ts";
import { Failure } from "./form.tsx";

const DAYS = 7;
const LAST_WEEK = 8; // Bookings open 60 days ahead.

const PARTS = [
  { name: "morning", from: 0, to: 12 },
  { name: "afternoon", from: 12, to: 17 },
  { name: "evening", from: 17, to: 24 },
] as const;

export function WeekPicker(props: {
  serviceId: number;
  specialistId: number;
  value: string | null;
  onChange: (startsAt: string | null) => void;
}) {
  const { t } = useLanguage();
  const format = useFormat();
  const today = format.today();
  const [week, setWeek] = useState(() => {
    if (!props.value) return 0;
    const days = (Date.parse(format.dateOf(props.value)) - Date.parse(today)) / 86_400_000;
    return Math.max(0, Math.floor(days / DAYS));
  });
  const [picked, setPicked] = useState<string | null>(null);
  const from = addDays(today, week * DAYS);
  const { data: starts, error, isPending } = useAvailability({ ...props, from, days: DAYS });

  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = addDays(from, i);
    return { date, starts: (starts ?? []).filter((start) => format.dateOf(start) === date) };
  });
  // Without a choice, open the first day that has something free.
  const wanted = picked ?? (props.value && format.dateOf(props.value));
  const open = days.find((d) => d.date === wanted) ?? days.find((d) => d.starts.length > 0);

  const turn = (by: number) => {
    setWeek(week + by);
    setPicked(null);
  };

  return (
    <div className="week">
      <div className="week-head">
        <button
          type="button"
          className="button quiet"
          disabled={week === 0}
          onClick={() => turn(-1)}
        >
          {t.back}
        </button>
        <p aria-live="polite">
          {format.date(from, { day: "numeric", month: "long" })} –{" "}
          {format.date(addDays(from, DAYS - 1), { day: "numeric", month: "long" })}
        </p>
        <button
          type="button"
          className="button quiet"
          disabled={week === LAST_WEEK}
          onClick={() => turn(1)}
        >
          {t.next}
        </button>
      </div>

      <Failure error={error} />
      <ul className="days">
        {days.map((day) => (
          <li key={day.date}>
            <button
              type="button"
              aria-pressed={day === open}
              disabled={day.starts.length === 0}
              onClick={() => setPicked(day.date)}
            >
              <span>{format.date(day.date, { weekday: "short" })}</span>
              <strong>{format.date(day.date, { day: "numeric" })}</strong>
              <span className="visually-hidden">
                {day.starts.length === 0 ? t.week.noTimes : t.week.freeTimes(day.starts.length)}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {isPending && <p className="muted">{t.week.searching}</p>}
      {starts && !open && <p className="muted">{t.week.empty}</p>}
      {open &&
        PARTS.map((part) => {
          const inPart = open.starts.filter((start) => {
            const hour = format.hourOf(start);
            return hour >= part.from && hour < part.to;
          });
          if (inPart.length === 0) return null;
          return (
            <div key={part.name} className="times">
              <h3>{t.week[part.name]}</h3>
              <ul>
                {inPart.map((start) => (
                  <li key={start}>
                    <button
                      type="button"
                      aria-pressed={start === props.value}
                      onClick={() => props.onChange(start)}
                    >
                      {format.time(start)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
    </div>
  );
}
