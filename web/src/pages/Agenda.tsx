import { useState } from "react";
import { Link } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { CalendarLink } from "../components/CalendarLink.tsx";
import { ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { addDays, useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useAgenda, useMe } from "../queries.ts";

const HOUR_HEIGHT = 6.75; // rem; a longer appointment is a taller block
const USUAL_DAY = { from: 9, to: 18 };

export function Agenda() {
  const me = useMe();
  const { t } = useLanguage();
  const format = useFormat();
  const today = format.today();
  const [date, setDate] = useState(today);
  const agenda = useAgenda(date, 1);

  const kept = agenda.data?.filter((a) => a.status !== "cancelled" && a.status !== "expired") ?? [];
  const bySpecialist = Map.groupBy(kept, (a) => a.specialistName);
  const columns = [...bySpecialist].sort(([a], [b]) => a.localeCompare(b, "ro"));

  return (
    <Page title={me?.role === "specialist" ? t.menu.myAgenda : t.menu.agenda}>
      <div className="agenda-head">
        <p aria-live="polite">
          {format.date(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
        <button
          type="button"
          className="button quiet"
          onClick={() => setDate(addDays(date, -1))}
          aria-label={t.agenda.previousDay}
        >
          {t.back}
        </button>
        <button
          type="button"
          className="button quiet"
          onClick={() => setDate(today)}
          disabled={date === today}
        >
          {t.agenda.today}
        </button>
        <button
          type="button"
          className="button quiet"
          onClick={() => setDate(addDays(date, 1))}
          aria-label={t.agenda.nextDay}
        >
          {t.next}
        </button>
        <input
          type="date"
          aria-label={t.agenda.chooseDay}
          value={date}
          onChange={(event) => event.target.value && setDate(event.target.value)}
        />
      </div>

      <ListState query={agenda} empty={kept.length === 0}>
        {t.agenda.empty}
      </ListState>
      {me?.role === "specialist" && <CalendarLink />}
      {kept.length > 0 && <DayGrid columns={columns} isToday={date === today} />}
    </Page>
  );
}

/** One column per specialist, with every appointment as tall as it is long. */
function DayGrid(props: { columns: [string, AppointmentView[]][]; isToday: boolean }) {
  const { t, pick } = useLanguage();
  const format = useFormat();
  const hourOf = (instant: string) => {
    const [hours = 0, minutes = 0] = format.time(instant).split(":").map(Number);
    return hours + minutes / 60;
  };
  const all = props.columns.flatMap(([, appointments]) => appointments);
  const from = Math.min(USUAL_DAY.from, ...all.map((a) => Math.floor(hourOf(a.startsAt))));
  const to = Math.max(USUAL_DAY.to, ...all.map((a) => Math.ceil(hourOf(a.endsAt))));
  const place = (hour: number) => `${(hour - from) * HOUR_HEIGHT}rem`;
  const now = hourOf(new Date().toISOString());

  return (
    <div className="agenda" style={{ "--columns": props.columns.length } as React.CSSProperties}>
      <ol className="hours" aria-hidden="true" style={{ height: place(to) }}>
        {Array.from({ length: to - from }, (_, i) => (
          <li key={from + i} style={{ top: place(from + i) }}>
            {from + i}:00
          </li>
        ))}
      </ol>
      {props.columns.map(([name, appointments]) => (
        <section key={name} aria-label={name}>
          <h2>{name}</h2>
          <ul
            style={{
              height: place(to),
              backgroundSize: `100% ${HOUR_HEIGHT}rem`,
            }}
          >
            {appointments.map((a) => (
              <li
                key={a.id}
                style={{
                  top: place(hourOf(a.startsAt)),
                  height: `${(hourOf(a.endsAt) - hourOf(a.startsAt)) * HOUR_HEIGHT}rem`,
                }}
              >
                <Link to={`/appointments/${a.id}`} className={`visit ${a.status}`}>
                  <strong>{a.patientName}</strong>
                  <span>
                    {format.time(a.startsAt)} – {format.time(a.endsAt)},{" "}
                    {pick(a.serviceName, a.serviceNameEn)}
                  </span>
                  {a.status !== "confirmed" && <span>{t.status[a.status]}</span>}
                </Link>
              </li>
            ))}
            {props.isToday && now >= from && now < to && (
              <li className="now" aria-hidden="true" style={{ top: place(now) }} />
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}
