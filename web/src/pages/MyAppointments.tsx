import { Link } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { STATUS, useFormat } from "../format.ts";
import { useMyAppointments } from "../queries.ts";

const isActive = (a: AppointmentView) =>
  (a.status === "confirmed" || a.status === "awaiting_payment") &&
  Date.parse(a.endsAt) > Date.now();

export function MyAppointments() {
  const appointments = useMyAppointments();
  // The server sends the newest first; what comes next should be at the top.
  const next = appointments.data?.filter(isActive).reverse() ?? [];
  const past = appointments.data?.filter((a) => !isActive(a)) ?? [];

  return (
    <Page title="Programările mele">
      <ListState query={appointments} empty={next.length === 0}>
        Nu aveți nicio programare în viitor.
      </ListState>
      <AppointmentList appointments={next} />
      <div className="actions">
        <Link className="button" to="/">
          Faceți o programare
        </Link>
      </div>
      {past.length > 0 && (
        <section className="later">
          <h2>Istoric</h2>
          <AppointmentList appointments={past} />
        </section>
      )}
    </Page>
  );
}

function AppointmentList({ appointments }: { appointments: AppointmentView[] }) {
  const format = useFormat();
  if (appointments.length === 0) return null;
  return (
    <ul className="rows">
      {appointments.map((a) => (
        <li key={a.id}>
          <Link to={`/programari/${a.id}`}>
            {format.day(a.startsAt)}, {format.time(a.startsAt)}
          </Link>
          <span>
            {a.serviceName}, {a.specialistName}
          </span>
          <span className={`status ${a.status}`}>{STATUS[a.status]}</span>
        </li>
      ))}
    </ul>
  );
}
