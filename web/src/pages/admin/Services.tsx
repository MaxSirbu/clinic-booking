import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AdminServiceView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Failure, Field, ListState, onSubmit, text } from "../../components/form.tsx";
import { Modal } from "../../components/Modal.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useAdminServices, useProducts, useRooms } from "../../queries.ts";
import { Rooms } from "./Rooms.tsx";

export function Services() {
  const { t, pick } = useLanguage();
  const services = useAdminServices();
  const format = useFormat();
  const [edited, setEdited] = useState<AdminServiceView | "new" | null>(null);

  return (
    <Page title={t.menu.services}>
      <ListState query={services} empty={services.data?.length === 0}>
        {t.services.empty}
      </ListState>
      <ul className="rows">
        {services.data?.map((service) => (
          <li key={service.id}>
            <button type="button" className="link" onClick={() => setEdited(service)}>
              {pick(service.name, service.nameEn)}
            </button>
            <span>
              {t.minutes(service.durationMinutes)}, {format.money(service.priceCents)}
              {service.depositCents > 0 &&
                `, ${t.services.deposit(format.money(service.depositCents))}`}
            </span>
            {!service.active && <span className="status">{t.services.retired}</span>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button" onClick={() => setEdited("new")}>
          {t.services.add}
        </button>
      </div>
      <Rooms />
      {edited && (
        <ServiceForm service={edited === "new" ? null : edited} onClose={() => setEdited(null)} />
      )}
    </Page>
  );
}

function ServiceForm(props: { service: AdminServiceView | null; onClose: () => void }) {
  const { t } = useLanguage();
  const { service } = props;
  const rooms = useRooms();
  const products = useProducts();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const body = {
        name: text(form, "name"),
        nameEn: text(form, "nameEn"),
        description: text(form, "description"),
        descriptionEn: text(form, "descriptionEn"),
        durationMinutes: Number(form.get("minutes")),
        // The form works in lei, the server in bani.
        priceCents: Math.round(Number(form.get("price")) * 100),
        depositCents: Math.round(Number(form.get("deposit")) * 100),
        breakMinutes: Number(form.get("break")),
        roomIds: form.getAll("room").map(Number),
        products: products.data
          ?.map((p) => ({ productId: p.id, quantity: Number(form.get(`product-${p.id}`)) }))
          .filter((use) => use.quantity > 0),
        active: form.has("active"),
      };
      return service
        ? api("PUT", `/admin/services/${service.id}`, body)
        : api("POST", "/admin/services", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "services"] });
      queryClient.invalidateQueries({ queryKey: ["services"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      props.onClose();
    },
  });

  return (
    <Modal title={service ? t.services.edit : t.services.new} onClose={props.onClose}>
      <form onSubmit={onSubmit(save.mutate)}>
        <Field
          label={t.services.name}
          name="name"
          defaultValue={service?.name}
          minLength={2}
          required
        />
        <Field
          label={t.services.nameEn}
          name="nameEn"
          defaultValue={service?.nameEn}
          maxLength={100}
        />
        <Field
          label={t.services.description}
          name="description"
          defaultValue={service?.description}
          maxLength={500}
        />
        <Field
          label={t.services.descriptionEn}
          name="descriptionEn"
          defaultValue={service?.descriptionEn}
          maxLength={500}
        />
        <div className="fields">
          <Field
            label={t.services.minutes}
            name="minutes"
            type="number"
            min={5}
            max={480}
            defaultValue={service?.durationMinutes ?? 50}
            required
          />
          <Field
            label={t.services.breakMinutes}
            name="break"
            type="number"
            min={0}
            max={120}
            defaultValue={service?.breakMinutes ?? 0}
            required
          />
          <Field
            label={t.services.price}
            name="price"
            type="number"
            min={0}
            step="0.01"
            defaultValue={service ? service.priceCents / 100 : undefined}
            required
          />
          <Field
            label={t.services.depositLei}
            name="deposit"
            type="number"
            min={0}
            step="0.01"
            defaultValue={service ? service.depositCents / 100 : 0}
            required
          />
        </div>
        {rooms.data && rooms.data.length > 0 && (
          <fieldset className="field">
            <legend>{t.services.rooms}</legend>
            {rooms.data.map((room) => (
              <label key={room.id} className="check">
                <input
                  type="checkbox"
                  name="room"
                  value={room.id}
                  defaultChecked={service?.roomIds.includes(room.id)}
                />
                {room.name}
              </label>
            ))}
          </fieldset>
        )}
        {products.data && products.data.length > 0 && (
          <fieldset className="field">
            <legend>{t.services.uses}</legend>
            <div className="fields">
              {products.data.map((product) => (
                <Field
                  key={product.id}
                  label={`${product.name} (${product.unit})`}
                  name={`product-${product.id}`}
                  type="number"
                  min={0}
                  max={10000}
                  defaultValue={
                    service?.products.find((use) => use.productId === product.id)?.quantity ?? 0
                  }
                />
              ))}
            </div>
          </fieldset>
        )}
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={service?.active ?? true} />
          {t.services.active}
        </label>
        {service && <p className="hint">{t.services.oldOnes}</p>}
        <Failure error={save.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={save.isPending || !products.data}>
            {t.save}
          </button>
          <button type="button" className="button quiet" onClick={props.onClose}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
