import { Link } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";

/** Appointments under each other, with a link to each one. */
export function AppointmentRows({ appointments }: { appointments: AppointmentView[] }) {
  const { t, pick } = useLanguage();
  const format = useFormat();
  return (
    <ul className="rows">
      {appointments.map((a) => (
        <li key={a.id}>
          <Link to={`/appointments/${a.id}`}>
            {format.shortDate(a.startsAt)}, {format.time(a.startsAt)}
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
