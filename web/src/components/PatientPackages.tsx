import { useQueryClient } from "@tanstack/react-query";
import type { PatientCard } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { usePackages } from "../queries.ts";
import { FormModal } from "./FormModal.tsx";
import { Choice } from "./form.tsx";
import { MethodChoice, readMethod } from "./MoneyFields.tsx";

export function PatientPackages({ card }: { card: PatientCard }) {
  const { t } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const offers = usePackages().data?.filter((offer) => offer.active) ?? [];
  if (offers.length === 0 && card.packages.length === 0) return null;

  return (
    <section>
      <h2>{t.packages.title}</h2>
      <ul className="rows">
        {card.packages.map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong>
            <span>
              {t.packages.used(p.used, p.visits)}
              <span className="hint">
                {" "}
                {t.packages.until(
                  format.date(p.expiresOn, { day: "numeric", month: "short", year: "numeric" }),
                )}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {offers.length > 0 && (
        <div className="actions">
          <FormModal
            button={t.packages.sell}
            title={t.packages.sell}
            submit={t.packages.sold}
            onSave={async (form) => {
              await api("POST", `/admin/patients/${card.id}/packages`, {
                packageId: Number(form.get("package")),
                method: readMethod(form),
              });
              queryClient.invalidateQueries({ queryKey: ["patients"] });
              queryClient.invalidateQueries({ queryKey: ["money"] });
            }}
          >
            <Choice label={t.packages.one} name="package">
              {offers.map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offer.name}, {format.money(offer.priceCents)}
                </option>
              ))}
            </Choice>
            <MethodChoice />
          </FormModal>
        </div>
      )}
    </section>
  );
}
