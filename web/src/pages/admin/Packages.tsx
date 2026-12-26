import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PackageView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { FormWindow } from "../../components/FormModal.tsx";
import { Choice, Field, ListState, text } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useAdminServices, usePackages } from "../../queries.ts";

export function Packages() {
  const { t, pick } = useLanguage();
  const format = useFormat();
  const packages = usePackages();
  const [edited, setEdited] = useState<PackageView | "new" | null>(null);
  return (
    <Page title={t.menu.packages}>
      <p>{t.packages.why}</p>
      <ListState query={packages} empty={packages.data?.length === 0}>
        {t.packages.empty}
      </ListState>
      <ul className="rows">
        {packages.data?.map((p) => (
          <li key={p.id}>
            <button type="button" className="link" onClick={() => setEdited(p)}>
              {p.name}
            </button>
            <span>
              {t.packages.offer(p.visits, pick(p.serviceName, p.serviceNameEn))},{" "}
              {format.money(p.priceCents)}
              <span className="hint"> {t.packages.valid(p.validDays)}</span>
            </span>
            {!p.active && <span className="status">{t.packages.retired}</span>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button" onClick={() => setEdited("new")}>
          {t.packages.add}
        </button>
      </div>
      {edited && (
        <PackageForm offer={edited === "new" ? null : edited} onClose={() => setEdited(null)} />
      )}
    </Page>
  );
}

function PackageForm({ offer, onClose }: { offer: PackageView | null; onClose: () => void }) {
  const { t, pick } = useLanguage();
  const queryClient = useQueryClient();
  const services = useAdminServices();
  return (
    <FormWindow
      title={offer ? t.packages.edit : t.packages.add}
      onClose={onClose}
      onSave={async (form) => {
        const body = {
          name: text(form, "name"),
          serviceId: Number(form.get("service")),
          visits: Number(form.get("visits")),
          priceCents: Math.round(Number(form.get("price")) * 100),
          validDays: Number(form.get("validDays")),
          active: form.has("active"),
        };
        await (offer
          ? api("PUT", `/admin/packages/${offer.id}`, body)
          : api("POST", "/admin/packages", body));
        queryClient.invalidateQueries({ queryKey: ["money"] });
      }}
    >
      <Field
        label={t.services.name}
        name="name"
        defaultValue={offer?.name}
        minLength={2}
        required
      />
      {services.data && (
        <Choice label={t.service} name="service" defaultValue={offer?.serviceId}>
          {services.data.map((s) => (
            <option key={s.id} value={s.id}>
              {pick(s.name, s.nameEn)}
            </option>
          ))}
        </Choice>
      )}
      <div className="fields">
        <Field
          label={t.packages.visits}
          name="visits"
          type="number"
          min={2}
          max={100}
          defaultValue={offer?.visits ?? 10}
          required
        />
        <Field
          label={t.services.price}
          name="price"
          type="number"
          min={0}
          step="0.01"
          defaultValue={offer ? offer.priceCents / 100 : undefined}
          required
        />
        <Field
          label={t.packages.days}
          name="validDays"
          type="number"
          min={1}
          max={1095}
          defaultValue={offer?.validDays ?? 180}
          required
        />
      </div>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={offer?.active ?? true} />
        {t.packages.active}
      </label>
      {offer && <p className="hint">{t.packages.oldOnes}</p>}
    </FormWindow>
  );
}
