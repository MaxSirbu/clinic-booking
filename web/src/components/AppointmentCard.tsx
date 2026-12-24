import type { ReactNode } from "react";

type Line = { label: string; value: string | null };

/** The paper card from the clinic's desk: printed labels, and values "written" in blue. */
export function AppointmentCard(props: {
  day: string | null;
  hours: string | null;
  lines: Line[];
  stamp?: { text: string; bad: boolean };
  children?: ReactNode;
}) {
  return (
    <section className="card" aria-label="Cartonașul programării">
      {props.stamp && <p className={props.stamp.bad ? "stamp bad" : "stamp"}>{props.stamp.text}</p>}
      <p className="card-when">
        <Written value={props.day} blank="Ziua" />
        <Written value={props.hours} blank="Ora" />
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
