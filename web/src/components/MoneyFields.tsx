import type { LedgerEntry } from "../../../server/src/schemas.ts";
import { useLanguage } from "../language.ts";
import { Choice, Field } from "./form.tsx";

export type Method = Exclude<LedgerEntry["method"], "online">;

/** An amount in lei. The server counts in bani. */
export function AmountField(props: { label: string; name?: string; cents?: number; max?: number }) {
  return (
    <Field
      label={props.label}
      name={props.name ?? "amount"}
      type="number"
      min={0.01}
      max={props.max === undefined ? undefined : props.max / 100}
      step="0.01"
      defaultValue={props.cents === undefined ? undefined : props.cents / 100}
      required
    />
  );
}
export const readCents = (form: FormData, name = "amount") =>
  Math.round(Number(form.get(name)) * 100);

export function MethodChoice() {
  const { t } = useLanguage();
  return (
    <Choice label={t.money.method} name="method">
      <option value="cash">{t.money.methods.cash}</option>
      <option value="card">{t.money.methods.card}</option>
      <option value="transfer">{t.money.methods.transfer}</option>
    </Choice>
  );
}
export const readMethod = (form: FormData) => String(form.get("method")) as Method;
