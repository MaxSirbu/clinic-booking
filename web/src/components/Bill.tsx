import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { AppointmentView, BillView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useBill } from "../queries.ts";
import { FormModal } from "./FormModal.tsx";
import { Failure } from "./form.tsx";
import { AmountField, MethodChoice, readCents, readMethod } from "./MoneyFields.tsx";

/** What a visit costs, what was paid, and the buttons for taking money. */
export function Bill({ appointment }: { appointment: AppointmentView }) {
  const { t } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const bill = useBill(appointment.id).data;
  const path = `/appointments/${appointment.id}/bill`;

  const show = (changed: BillView) => {
    queryClient.setQueryData(["money", "bill", appointment.id], changed);
    queryClient.invalidateQueries({ queryKey: ["appointments"] });
    queryClient.invalidateQueries({ queryKey: ["patients"] });
    queryClient.invalidateQueries({ queryKey: ["money"] });
  };
  const usePackage = useMutation({
    mutationFn: (patientPackageId: number | null) =>
      api<BillView>("PUT", `${path}/package`, { patientPackageId }),
    onSuccess: show,
  });
  if (!bill) return null;
  const atDesk = bill.entries
    .filter((e) => !e.voided && e.method !== "online")
    .reduce((sum, e) => sum + (e.kind === "income" ? e.amountCents : -e.amountCents), 0);

  return (
    <section className="part">
      <h2>{t.bill.title}</h2>
      <dl className="sums">
        <div>
          <dt>{t.price}</dt>
          <dd>{format.money(bill.priceCents)}</dd>
        </div>
        {bill.discountCents > 0 && (
          <div>
            <dt>{t.bill.discount}</dt>
            <dd>−{format.money(bill.discountCents)}</dd>
          </div>
        )}
        {bill.entries
          .filter((e) => !e.voided)
          .map((e) => (
            <div key={e.id}>
              <dt>
                {t.money.categories[e.category]}, {t.money.methods[e.method].toLowerCase()}
                <span className="hint"> {format.shortDate(e.happenedAt)}</span>
              </dt>
              <dd>
                {e.kind === "income" ? "" : "−"}
                {format.money(e.amountCents)}
              </dd>
            </div>
          ))}
        <div className="total">
          <dt>{t.bill.due}</dt>
          <dd>{format.money(bill.dueCents)}</dd>
        </div>
      </dl>
      {bill.package && (
        <p>
          {t.bill.paidByPackage(bill.package.name, bill.package.used, bill.package.visits)}{" "}
          <button type="button" className="link" onClick={() => usePackage.mutate(null)}>
            {t.bill.dropPackage}
          </button>
        </p>
      )}
      <Failure error={usePackage.error} />
      <div className="actions">
        {bill.dueCents > 0 && (
          <FormModal
            button={t.bill.pay}
            title={t.bill.pay}
            submit={t.bill.took}
            className="button"
            onSave={async (form) =>
              show(
                await api("POST", `${path}/payments`, {
                  amountCents: readCents(form),
                  method: readMethod(form),
                }),
              )
            }
          >
            <div className="fields">
              <AmountField label={t.money.amount} cents={bill.dueCents} max={bill.dueCents} />
              <MethodChoice />
            </div>
          </FormModal>
        )}
        {bill.usable.map((p) => (
          <button
            key={p.id}
            type="button"
            className="button quiet"
            disabled={usePackage.isPending}
            onClick={() => usePackage.mutate(p.id)}
          >
            {t.bill.usePackage(p.name, p.visits - p.used)}
          </button>
        ))}
        {bill.package === null && (bill.dueCents > 0 || bill.discountCents > 0) && (
          <FormModal
            button={t.bill.discount}
            title={t.bill.discount}
            onSave={async (form) =>
              show(
                await api("PUT", `${path}/discount`, {
                  discountCents: readCents(form, "discount"),
                }),
              )
            }
          >
            <DiscountField cents={bill.discountCents} />
          </FormModal>
        )}
        {atDesk > 0 && (
          <FormModal
            button={t.bill.giveBack}
            title={t.bill.giveBack}
            onSave={async (form) =>
              show(
                await api("POST", `${path}/refunds`, {
                  amountCents: readCents(form),
                  method: readMethod(form),
                }),
              )
            }
          >
            <div className="fields">
              <AmountField label={t.money.amount} cents={atDesk} max={atDesk} />
              <MethodChoice />
            </div>
          </FormModal>
        )}
      </div>
    </section>
  );
}

function DiscountField({ cents }: { cents: number }) {
  const { t } = useLanguage();
  return (
    <div className="field">
      <label htmlFor="discount">{t.money.amount}</label>
      <input
        id="discount"
        name="discount"
        type="number"
        min={0}
        step="0.01"
        defaultValue={cents / 100}
        required
      />
    </div>
  );
}
