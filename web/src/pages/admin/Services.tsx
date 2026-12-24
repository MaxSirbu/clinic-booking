import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ServiceView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Failure, Field, ListState, onSubmit, text } from "../../components/form.tsx";
import { Modal } from "../../components/Modal.tsx";
import { Page } from "../../components/Page.tsx";
import { minutes, useFormat } from "../../format.ts";
import { useAdminServices } from "../../queries.ts";

export function Services() {
  const services = useAdminServices();
  const format = useFormat();
  const [edited, setEdited] = useState<ServiceView | "new" | null>(null);

  return (
    <Page title="Servicii">
      <ListState query={services} empty={services.data?.length === 0}>
        Nu există servicii. Adăugați primul, ca pacienții să se poată programa.
      </ListState>
      <ul className="rows">
        {services.data?.map((service) => (
          <li key={service.id}>
            <button type="button" className="link" onClick={() => setEdited(service)}>
              {service.name}
            </button>
            <span>
              {minutes(service.durationMinutes)}, {format.money(service.priceCents)}
              {service.depositCents > 0 && `, avans ${format.money(service.depositCents)}`}
            </span>
            {!service.active && <span className="status">Retras</span>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button" onClick={() => setEdited("new")}>
          Adăugați un serviciu
        </button>
      </div>
      {edited && (
        <ServiceForm service={edited === "new" ? null : edited} onClose={() => setEdited(null)} />
      )}
    </Page>
  );
}

function ServiceForm(props: { service: ServiceView | null; onClose: () => void }) {
  const { service } = props;
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const body = {
        name: text(form, "name"),
        description: text(form, "description"),
        durationMinutes: Number(form.get("minutes")),
        // The form works in lei, the server in bani.
        priceCents: Math.round(Number(form.get("price")) * 100),
        depositCents: Math.round(Number(form.get("deposit")) * 100),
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
    <Modal title={service ? "Modificați serviciul" : "Serviciu nou"} onClose={props.onClose}>
      <form onSubmit={onSubmit(save.mutate)}>
        <Field label="Nume" name="name" defaultValue={service?.name} minLength={2} required />
        <Field
          label="Descriere"
          name="description"
          defaultValue={service?.description}
          maxLength={500}
        />
        <div className="fields">
          <Field
            label="Durata (minute)"
            name="minutes"
            type="number"
            min={5}
            max={480}
            defaultValue={service?.durationMinutes ?? 50}
            required
          />
          <Field
            label="Preț (lei)"
            name="price"
            type="number"
            min={0}
            step="0.01"
            defaultValue={service ? service.priceCents / 100 : undefined}
            required
          />
          <Field
            label="Avans (lei)"
            name="deposit"
            type="number"
            min={0}
            step="0.01"
            defaultValue={service ? service.depositCents / 100 : 0}
            required
          />
        </div>
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={service?.active ?? true} />
          Se poate programa online
        </label>
        {service && (
          <p className="hint">Programările deja făcute păstrează durata și prețul vechi.</p>
        )}
        <Failure error={save.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={save.isPending}>
            Salvați
          </button>
          <button type="button" className="button quiet" onClick={props.onClose}>
            Renunțați
          </button>
        </div>
      </form>
    </Modal>
  );
}
