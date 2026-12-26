import type { ReportView } from "../../../../server/src/schemas.ts";
import { Chart, type Point, Share } from "../../components/Chart.tsx";
import { ListState } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { PeriodPicker, usePeriod } from "../../components/PeriodPicker.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useReport } from "../../queries.ts";

export function Reports() {
  const { t } = useLanguage();
  const [period, setPeriod] = usePeriod();
  const report = useReport(period);
  return (
    <Page title={t.menu.reports}>
      <PeriodPicker value={period} onChange={setPeriod} />
      <ListState query={report}>{null}</ListState>
      {report.data && <Report report={report.data} />}
    </Page>
  );
}

function Report({ report: r }: { report: ReportView }) {
  const { t, pick } = useLanguage();
  const format = useFormat();
  const booked = r.bookedOnline + r.bookedAtReception;
  const ended = r.completed + r.noShows;
  const income = r.steps.reduce((sum, step) => sum + step.incomeCents, 0);

  const nameOf = ({ from, to }: { from: string; to: string }): Omit<Point, "value"> => {
    const day = (date: string) => format.date(date, { day: "numeric", month: "short" });
    if (r.step === "month") {
      return {
        label: format.date(from, { month: "long", year: "numeric" }),
        short: format.date(from, { month: "short" }),
      };
    }
    return { label: from === to ? day(from) : `${day(from)} – ${day(to)}`, short: day(from) };
  };
  const mostVisits = Math.max(...r.services.map((s) => s.visits));

  return (
    <>
      <dl className="figures">
        <Figure name={t.reports.completed} value={r.completed} />
        <Figure name={t.reports.income} value={format.money(income)} />
        <Figure name={t.reports.average} value={format.money(r.averageCents)} />
        <Figure
          name={t.reports.missed}
          value={`${ended ? Math.round((100 * r.noShows) / ended) : 0}%`}
          note={t.reports.missedOf(r.noShows, ended)}
        />
      </dl>

      <div className="sections part">
        <Chart
          title={t.reports.visitsOver[r.step]}
          points={r.steps.map((step) => ({ ...nameOf(step), value: step.visits }))}
          format={t.reports.visits}
          axis={String}
        />
        <Chart
          title={t.reports.incomeOver[r.step]}
          points={r.steps.map((step) => ({ ...nameOf(step), value: step.incomeCents / 100 }))}
          format={(lei) => format.money(lei * 100)}
          axis={format.number}
        />
      </div>

      <section className="part">
        <h2>{t.reports.patients}</h2>
        <dl className="figures small">
          <Figure name={t.reports.new} value={r.newPatients} />
          <Figure name={t.reports.returning} value={r.returningPatients} />
          <Figure
            name={t.reports.online}
            value={`${booked ? Math.round((100 * r.bookedOnline) / booked) : 0}%`}
            note={t.reports.onlineOf(r.bookedOnline, booked)}
          />
          <Figure name={t.reports.cancelled} value={r.cancelled} />
          <Figure name={t.reports.toCome} value={r.confirmed} />
        </dl>
      </section>

      <section className="part">
        <h2>{t.menu.specialists}</h2>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>{t.specialist}</th>
                <th className="number">{t.payroll.visits}</th>
                <th className="number">{t.payroll.value}</th>
                <th>{t.reports.busy}</th>
              </tr>
            </thead>
            <tbody>
              {r.specialists.map((s) => (
                <tr key={s.name}>
                  <td>{s.name}</td>
                  <td className="number">{s.visits}</td>
                  <td className="number">{format.money(s.valueCents)}</td>
                  <td>
                    <span className="with-share">
                      <Share part={s.busyPercent / 100} /> {s.busyPercent}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">{t.reports.busyWhy}</p>
      </section>

      {r.services.length > 0 && (
        <section className="part">
          <h2>{t.menu.services}</h2>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>{t.service}</th>
                  <th>{t.payroll.visits}</th>
                  <th className="number">{t.payroll.value}</th>
                </tr>
              </thead>
              <tbody>
                {r.services.map((s) => (
                  <tr key={s.name}>
                    <td>{pick(s.name, s.nameEn)}</td>
                    <td>
                      <span className="with-share">
                        <Share part={s.visits / mostVisits} /> {s.visits}
                      </span>
                    </td>
                    <td className="number">{format.money(s.valueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function Figure(props: { name: string; value: string | number; note?: string }) {
  return (
    <div>
      <dt>{props.name}</dt>
      <dd>
        {props.value}
        {props.note && <span className="hint">{props.note}</span>}
      </dd>
    </div>
  );
}
