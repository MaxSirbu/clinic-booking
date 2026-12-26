import { Link } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useMyAppointments } from "../queries.ts";

const isActive = (a: AppointmentView) =>
  (a.status === "confirmed" || a.status === "awaiting_payment") &&
  Date.parse(a.endsAt) > Date.now();

export function MyAppointments() {
  const { t } = useLanguage();
  const appointments = useMyAppointments();
  // The server sends the newest first; what comes next should be at the top.
  const next = appointments.data?.filter(isActive).reverse() ?? [];
  const past = appointments.data?.filter((a) => !isActive(a)) ?? [];

  return (
    <Page title={t.menu.myAppointments}>
      <ListState query={appointments} empty={next.length === 0}>
        {t.mine.empty}
      </ListState>
      <AppointmentList appointments={next} />
      <div className="actions">
        <Link className="button" to="/">
          {t.mine.book}
        </Link>
      </div>
      {past.length > 0 && (
        <section className="later">
          <h2>{t.mine.history}</h2>
          <AppointmentList appointments={past} />
        </section>
      )}
    </Page>
  );
}

function AppointmentList({ appointments }: { appointments: AppointmentView[] }) {
  const { t, pick } = useLanguage();
  const format = useFormat();
  if (appointments.length === 0) return null;
  return (
    <ul className="rows">
      {appointments.map((a) => (
        <li key={a.id}>
          <Link to={`/appointments/${a.id}`}>
            {format.day(a.startsAt)}, {format.time(a.startsAt)}
          </Link>
          <span>
            {pick(a.serviceName, a.serviceNameEn)}, {a.specialistName}
          </span>
          <span className={`status ${a.status}`}>{t.status[a.status]}</span>
        </li>
      ))}
    </ul>
  );
}
