import type { AppointmentChange } from "../../../server/src/schemas.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";

/** What happened to an appointment, from the oldest to the newest. */
export function History({ changes }: { changes: AppointmentChange[] }) {
  const { history: t } = useLanguage().t;
  const format = useFormat();
  const moment = (instant: string) => `${format.day(instant)}, ${format.time(instant)}`;
  return (
    <ol className="history">
      {changes.map((change) => (
        <li key={`${change.createdAt}${change.kind}`}>
          <span className="muted">{moment(change.createdAt)}</span>
          <span>
            {t[change.kind]}
            {change.actor !== "system" && ` (${change.userName ?? t.patient})`}
            {change.oldStartsAt &&
              `. ${t.before(moment(change.oldStartsAt), change.oldSpecialistName ?? "")}`}
          </span>
        </li>
      ))}
    </ol>
  );
}
