import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { AdminSpecialistView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Failure, Field, ListState, onSubmit, text } from "../../components/form.tsx";
import { Modal } from "../../components/Modal.tsx";
import { Page } from "../../components/Page.tsx";
import { useAdminServices, useAdminSpecialists } from "../../queries.ts";

export function Specialists() {
  const specialists = useAdminSpecialists();
  const [adding, setAdding] = useState(false);

  return (
    <Page title="Specialiști">
      <ListState query={specialists} empty={specialists.data?.length === 0}>
        Nu există specialiști. Adăugați primul.
      </ListState>
      <ul className="rows">
        {specialists.data?.map((person) => (
          <li key={person.id}>
            <Link to={`/administrare/specialisti/${person.id}`}>{person.name}</Link>
            <span>
              {person.title}
              {person.workingHours.length === 0 && ", fără program de lucru"}
            </span>
            {!person.active && <span className="status">Inactiv</span>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button" onClick={() => setAdding(true)}>
          Adăugați un specialist
        </button>
      </div>
      {adding && <NewSpecialist onClose={() => setAdding(false)} />}
    </Page>
  );
}

function NewSpecialist({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: (form: FormData) =>
      api<{ id: number }>("POST", "/admin/specialists", {
        ...readProfile(form),
        email: text(form, "email"),
      }),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "specialists"] });
      navigate(`/administrare/specialisti/${id}`);
    },
  });

  return (
    <Modal title="Specialist nou" onClose={onClose}>
      <form onSubmit={onSubmit(add.mutate)}>
        <Field
          label="Email"
          name="email"
          type="email"
          hint="Aici primește linkul pentru alegerea parolei."
          required
        />
        <ProfileFields />
        <Failure error={add.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={add.isPending}>
            Adăugați
          </button>
          <button type="button" className="button quiet" onClick={onClose}>
            Renunțați
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ProfileFields({ person }: { person?: AdminSpecialistView }) {
  const services = useAdminServices();
  return (
    <>
      <Field
        label="Nume și prenume"
        name="name"
        defaultValue={person?.name}
        minLength={2}
        required
      />
      <Field
        label="Specialitate"
        name="title"
        defaultValue={person?.title}
        minLength={2}
        required
      />
      <Field label="Despre" name="bio" defaultValue={person?.bio} maxLength={1000} />
      <Field
        label="Adresa"
        name="address"
        defaultValue={person?.address}
        maxLength={200}
        hint="Pacienții o văd la programare și în emailuri."
      />
      <fieldset className="field">
        <legend>Ce servicii oferă</legend>
        {services.data?.map((service) => (
          <label key={service.id} className="check">
            <input
              type="checkbox"
              name="serviceIds"
              value={service.id}
              defaultChecked={person?.serviceIds.includes(service.id)}
            />
            {service.name}
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={person?.active ?? true} />
        Primește programări online
      </label>
    </>
  );
}

export const readProfile = (form: FormData) => ({
  name: text(form, "name"),
  title: text(form, "title"),
  bio: text(form, "bio"),
  address: text(form, "address"),
  active: form.has("active"),
  serviceIds: form.getAll("serviceIds").map(Number),
});
