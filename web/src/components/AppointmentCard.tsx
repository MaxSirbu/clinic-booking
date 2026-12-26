import type { ReactNode } from "react";
import type { BookingView } from "../../../server/src/schemas.ts";
import { useLanguage } from "../language.ts";
import type { Texts } from "../texts/en.ts";

type Line = { label: string; value: string | null };

export const stampOf = (status: BookingView["status"], names: Texts["status"]) => ({
  text: names[status],
  bad: status === "cancelled" || status === "expired" || status === "no_show",
});

/** The paper card from the clinic's desk: printed labels, and values "written" in blue. */
export function AppointmentCard(props: {
  day: string | null;
  hours: string | null;
  lines: Line[];
  stamp?: { text: string; bad: boolean };
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <section className="card" aria-label={t.card.label}>
      {props.stamp && <p className={props.stamp.bad ? "stamp bad" : "stamp"}>{props.stamp.text}</p>}
      <p className="card-when">
        <Written value={props.day} blank={t.card.day} />
        <Written value={props.hours} blank={t.card.hour} />
      </p>
      <dl>
        {props.lines.map((line) => (
          <div key={line.label}>
            <dt>{line.label}</dt>
            <dd>
              <Written value={line.value} blank="" />
            </dd>
          </div>
        ))}
      </dl>
      {props.children}
    </section>
  );
}

function Written({ value, blank }: { value: string | null; blank: string }) {
  return value ? <span className="written">{value}</span> : <span className="blank">{blank}</span>;
}
