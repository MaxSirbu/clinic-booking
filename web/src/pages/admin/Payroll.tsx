import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PayrollRow } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { FormModal } from "../../components/FormModal.tsx";
import { Field, ListState } from "../../components/form.tsx";
import { MethodChoice, readMethod } from "../../components/MoneyFields.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { usePayroll } from "../../queries.ts";

export function Payroll() {
  const { t } = useLanguage();
  const today = useFormat().today();
  const [until, setUntil] = useState(today);
  const payroll = usePayroll(until);

  return (
    <Page title={t.menu.payroll}>
      <p>{t.payroll.how}</p>
      <div className="filters">
        <Field
          label={t.payroll.until}
          type="date"
          value={until}
          max={today}
          onChange={(event) => event.target.value && setUntil(event.target.value)}
        />
      </div>
      <ListState query={payroll} empty={payroll.data?.length === 0}>
        {t.payroll.empty}
      </ListState>
      {payroll.data && payroll.data.length > 0 && (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>{t.specialist}</th>
                <th>{t.payroll.rate}</th>
                <th className="number">{t.payroll.visits}</th>
                <th className="number">{t.payroll.value}</th>
                <th className="number">{t.payroll.earned}</th>
                <th>
                  <span className="visually-hidden">{t.payroll.pay}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {payroll.data.map((row) => (
                <Row key={row.specialistId} row={row} until={until} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

function Row({ row, until }: { row: PayrollRow; until: string }) {
  const { t } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["money"] });
  const path = `/admin/payroll/${row.specialistId}`;
  const rate = [
    row.percent > 0 && `${row.percent}%`,
    row.fixedCents > 0 && t.payroll.perVisit(format.money(row.fixedCents)),
  ].filter(Boolean);
  return (
    <tr>
      <td>
        <strong>{row.name}</strong>
      </td>
      <td>
        <FormModal
          className="link"
          button={rate.join(" + ") || t.payroll.setRate}
          title={t.payroll.rateOf(row.name)}
          onSave={async (form) => {
            await api("PUT", path, {
              percent: Number(form.get("percent")),
              fixedCents: Math.round(Number(form.get("fixed")) * 100),
            });
            refresh();
          }}
        >
          <Field
            label={t.payroll.percent}
            name="percent"
            type="number"
            min={0}
            max={100}
            defaultValue={row.percent}
            required
          />
          <Field
            label={t.payroll.fixed}
            name="fixed"
            type="number"
            min={0}
            step="0.01"
            defaultValue={row.fixedCents / 100}
            required
          />
        </FormModal>
      </td>
      <td className="number">{row.visits}</td>
      <td className="number">{format.money(row.valueCents)}</td>
      <td className="number">
        <strong>{format.money(row.earnedCents)}</strong>
      </td>
      <td className="number">
        <FormModal
          button={t.payroll.pay}
          title={t.payroll.payTo(row.name, format.money(row.earnedCents))}
          submit={t.payroll.paid}
          disabled={row.earnedCents === 0}
          onSave={async (form) => {
            await api("POST", `${path}/pay`, { until, method: readMethod(form) });
            refresh();
          }}
        >
          <p>{t.payroll.payWhy}</p>
          <MethodChoice />
        </FormModal>
      </td>
    </tr>
  );
}
