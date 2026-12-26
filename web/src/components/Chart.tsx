import { type PointerEvent, useState } from "react";
import { useLanguage } from "../language.ts";

export type Point = { label: string; short: string; value: number };

/** The first round number from the largest value up. Half of it is a whole number too. */
function roundUp(largest: number) {
  if (largest <= 0) return 0;
  const size = 10 ** Math.floor(Math.log10(largest));
  const top = [1, 2, 4, 6, 8, 10].find((step) => step * size >= largest)! * size;
  return Math.max(top, 2);
}

/** Columns over time. The same numbers are in a table below, for screen readers and copying. */
export function Chart(props: {
  title: string;
  points: Point[];
  format: (value: number) => string;
  axis?: (value: number) => string;
}) {
  const { t } = useLanguage();
  const { points, format, axis = format } = props;
  const [active, setActive] = useState<number | null>(null);
  const values = points.map((point) => point.value);
  const top = roundUp(Math.max(0, ...values));
  const bottom = -roundUp(-Math.min(0, ...values));
  if (top === bottom) return null;

  const height = (value: number) => (100 * Math.abs(value)) / (top - bottom);
  const fromBottom = (value: number) => (100 * (value - bottom)) / (top - bottom);
  const ticks = [...new Set([bottom, 0, top / 2, top])];
  const every = Math.ceil(points.length / 6);

  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * points.length);
    setActive(Math.min(points.length - 1, Math.max(0, index)));
  };
  const shown = active === null ? undefined : points[active];

  return (
    <figure className="chart">
      <figcaption>{props.title}</figcaption>
      <div className="plot" aria-hidden="true">
        {ticks.map((tick) => (
          <div
            key={tick}
            className={tick === 0 ? "tick zero" : "tick"}
            style={{ bottom: `${fromBottom(tick)}%` }}
          >
            <span>{axis(tick)}</span>
          </div>
        ))}
        <div
          className="columns"
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => setActive(null)}
        >
          {points.map((p, i) => (
            <div key={p.label} className={i === active ? "slot active" : "slot"}>
              <div
                className={p.value < 0 ? "column below" : "column"}
                style={{
                  height: `${height(p.value)}%`,
                  bottom: `${fromBottom(Math.min(p.value, 0))}%`,
                }}
              />
              {i % every === 0 && <span className="slot-name">{p.short}</span>}
            </div>
          ))}
          {shown && active !== null && (
            <div
              className="tip"
              style={
                active < points.length / 2
                  ? { left: `${(100 * (active + 1)) / points.length}%` }
                  : { right: `${(100 * (points.length - active)) / points.length}%` }
              }
            >
              <strong>{format(shown.value)}</strong>
              <br />
              {shown.label}
            </div>
          )}
        </div>
      </div>
      <details>
        <summary>{t.reports.asTable}</summary>
        <table>
          <tbody>
            {points.map((p) => (
              <tr key={p.label}>
                <th scope="row">{p.label}</th>
                <td className="number">{format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** A thin bar next to a number in a table. */
export function Share({ part }: { part: number }) {
  return (
    <span className="share" aria-hidden="true">
      <span style={{ width: `${Math.min(100, Math.max(0, 100 * part))}%` }} />
    </span>
  );
}
