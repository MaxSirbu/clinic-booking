import { useState } from "react";
import { addDays, useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { Field } from "./form.tsx";

export type Period = { from: string; to: string };

const monthOf = (date: string): Period => {
  const from = `${date.slice(0, 8)}01`;
  const next = `${addDays(from, 31).slice(0, 8)}01`;
  return { from, to: addDays(next, -1) };
};

/** This month at first. */
export function usePeriod() {
  const today = useFormat().today();
  return useState<Period>(() => monthOf(today));
}

export function PeriodPicker(props: { value: Period; onChange: (period: Period) => void }) {
  const { value, onChange } = props;
  const { t } = useLanguage();
  const thisMonth = monthOf(useFormat().today());
  const lastMonth = monthOf(addDays(thisMonth.from, -1));
  const is = (period: Period) => period.from === value.from && period.to === value.to;
  const change = (part: Partial<Period>) => {
    const next = { ...value, ...part };
    if (next.from && next.to && next.from <= next.to) onChange(next);
  };
  return (
    <div className="filters">
      <button
        type="button"
        className="button quiet"
        aria-pressed={is(thisMonth)}
        onClick={() => onChange(thisMonth)}
      >
        {t.period.thisMonth}
      </button>
      <button
        type="button"
        className="button quiet"
        aria-pressed={is(lastMonth)}
        onClick={() => onChange(lastMonth)}
      >
        {t.period.lastMonth}
      </button>
      <Field
        label={t.period.from}
        type="date"
        value={value.from}
        max={value.to}
        onChange={(event) => change({ from: event.target.value })}
      />
      <Field
        label={t.period.to}
        type="date"
        value={value.to}
        min={value.from}
        onChange={(event) => change({ to: event.target.value })}
      />
    </div>
  );
}
