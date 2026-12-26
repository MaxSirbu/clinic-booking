import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import type { LedgerEntry } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Confirm } from "../../components/Confirm.tsx";
import { FormModal } from "../../components/FormModal.tsx";
import { Choice, Failure, Field, ListState, text } from "../../components/form.tsx";
import { AmountField, MethodChoice, readCents, readMethod } from "../../components/MoneyFields.tsx";
import { Page } from "../../components/Page.tsx";
import { PeriodPicker, usePeriod } from "../../components/PeriodPicker.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useLedger } from "../../queries.ts";

export function Finance() {
  const { t } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const [period, setPeriod] = usePeriod();
  const ledger = useLedger(period);
  const report = ledger.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["money"] });
  const cross = useMutation({
    mutationFn: (id: number) => api("POST", `/admin/ledger/${id}/void`),
    onSettled: refresh,
  });

  return (
    <Page title={t.menu.finance}>
      <PeriodPicker value={period} onChange={setPeriod} />
      {report && (
        <dl className="figures">
          <div>
            <dt>{t.money.income}</dt>
            <dd>{format.money(report.incomeCents)}</dd>
          </div>
          <div>
            <dt>{t.money.expenses}</dt>
            <dd>{format.money(report.expenseCents)}</dd>
          </div>
          <div>
            <dt>{t.money.left}</dt>
            <dd>{format.money(report.incomeCents - report.expenseCents)}</dd>
          </div>
        </dl>
      )}
      <div className="actions">
        <EntryForm onSaved={refresh} />
        <a
          className="button quiet"
          href={`/api/admin/ledger.csv?from=${period.from}&to=${period.to}`}
          download
        >
          {t.download}
        </a>
      </div>

      {report && report.entries.length > 0 && (
        <div className="sections part">
          <Totals
            title={t.money.byMethod}
            rows={report.byMethod.map((r) => [t.money.methods[r.method], r])}
          />
          <Totals
            title={t.money.byCategory}
            rows={report.byCategory.map((r) => [t.money.categories[r.category], r])}
          />
        </div>
      )}

      <section className="part">
        <h2>{t.money.entries}</h2>
        <ListState query={ledger} empty={report?.entries.length === 0}>
          {t.money.empty}
        </ListState>
        <Failure error={cross.error} />
        {report && report.entries.length > 0 && (
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>{t.money.date}</th>
                  <th>{t.money.what}</th>
                  <th>{t.money.method}</th>
                  <th className="number">{t.money.amount}</th>
                  <th>
                    <span className="visually-hidden">{t.money.cross}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.entries.map((entry) => (
                  <Entry key={entry.id} entry={entry} onCross={() => cross.mutate(entry.id)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Page>
  );
}

function Entry({ entry: e, onCross }: { entry: LedgerEntry; onCross: () => void }) {
  const { t } = useLanguage();
  const format = useFormat();
  const about = [e.patientName, e.specialistName, e.note].filter(Boolean).join(", ");
  return (
    <tr className={e.voided ? "crossed" : undefined}>
      <td>{format.shortDate(e.happenedAt)}</td>
      <td>
        {e.appointmentId ? (
          <Link to={`/appointments/${e.appointmentId}`}>{t.money.categories[e.category]}</Link>
        ) : (
          <strong>{t.money.categories[e.category]}</strong>
        )}
        {about && <span className="hint"> {about}</span>}
      </td>
      <td>{t.money.methods[e.method]}</td>
      <td className="number">
        {e.kind === "income" ? "" : "−"}
        {format.money(e.amountCents)}
      </td>
      <td className="number">
        {!e.voided && e.method !== "online" && (
          <Confirm
            className="link"
            button={t.money.cross}
            question={t.money.crossQuestion}
            yes={t.money.crossYes}
            no={t.cancel}
            onYes={onCross}
          >
            <p>{t.money.crossWhy}</p>
          </Confirm>
        )}
      </td>
    </tr>
  );
}

function Totals(props: {
  title: string;
  rows: [string, { incomeCents: number; expenseCents: number }][];
}) {
  const { t } = useLanguage();
  const format = useFormat();
  return (
    <section>
      <h2>{props.title}</h2>
      <table>
        <thead>
          <tr>
            <th>
              <span className="visually-hidden">{props.title}</span>
            </th>
            <th className="number">{t.money.income}</th>
            <th className="number">{t.money.expenses}</th>
          </tr>
        </thead>
        <tbody>
          {props.rows.map(([name, total]) => (
            <tr key={name}>
              <td>{name}</td>
              <td className="number">{total.incomeCents > 0 && format.money(total.incomeCents)}</td>
              <td className="number">
                {total.expenseCents > 0 && format.money(total.expenseCents)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function EntryForm({ onSaved }: { onSaved: () => void }) {
  const { t } = useLanguage();
  const [kind, setKind] = useState("expense");
  return (
    <FormModal
      button={t.money.add}
      title={t.money.add}
      className="button"
      onSave={async (form) => {
        await api("POST", "/admin/ledger", {
          kind,
          category: String(form.get("category")),
          method: readMethod(form),
          amountCents: readCents(form),
          note: text(form, "note"),
        });
        onSaved();
      }}
    >
      <Choice label={t.money.kind} value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="expense">{t.money.expense}</option>
        <option value="income">{t.money.income}</option>
      </Choice>
      <Choice label={t.money.category} name="category">
        {(["supplies", "rent", "marketing", "taxes", "other"] as const).map((category) => (
          <option key={category} value={category}>
            {t.money.categories[category]}
          </option>
        ))}
      </Choice>
      <div className="fields">
        <AmountField label={t.money.amount} />
        <MethodChoice />
      </div>
      <Field label={t.money.note} name="note" maxLength={300} />
    </FormModal>
  );
}
