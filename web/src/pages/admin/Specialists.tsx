import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { AdminSpecialistView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Failure, Field, ListState, onSubmit, text } from "../../components/form.tsx";
import { Modal } from "../../components/Modal.tsx";
import { Page } from "../../components/Page.tsx";
import { useLanguage } from "../../language.ts";
import { useAdminServices, useAdminSpecialists } from "../../queries.ts";

export function Specialists() {
  const { t, pick } = useLanguage();
  const specialists = useAdminSpecialists();
  const [adding, setAdding] = useState(false);

  return (
    <Page title={t.menu.specialists}>
      <ListState query={specialists} empty={specialists.data?.length === 0}>
        {t.specialists.empty}
      </ListState>
      <ul className="rows">
        {specialists.data?.map((person) => (
          <li key={person.id}>
            <Link to={`/admin/specialists/${person.id}`}>{person.name}</Link>
            <span>
              {pick(person.title, person.titleEn)}
              {person.workingHours.length === 0 && `, ${t.specialists.noHours}`}
            </span>
            {!person.active && <span className="status">{t.specialists.inactive}</span>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button" onClick={() => setAdding(true)}>
          {t.specialists.add}
        </button>
      </div>
      {adding && <NewSpecialist onClose={() => setAdding(false)} />}
    </Page>
  );
}

function NewSpecialist({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage();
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
      navigate(`/admin/specialists/${id}`);
    },
  });

  return (
    <Modal title={t.specialists.new} onClose={onClose}>
      <form onSubmit={onSubmit(add.mutate)}>
        <Field label={t.email} name="email" type="email" hint={t.specialists.emailHint} required />
        <ProfileFields />
        <Failure error={add.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={add.isPending}>
            {t.add}
          </button>
          <button type="button" className="button quiet" onClick={onClose}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ProfileFields({ person }: { person?: AdminSpecialistView }) {
  const { t, pick } = useLanguage();
  const services = useAdminServices();
  return (
    <>
      <Field label={t.fullName} name="name" defaultValue={person?.name} minLength={2} required />
      <Field
        label={t.specialists.title}
        name="title"
        defaultValue={person?.title}
        minLength={2}
        required
      />
      <Field
        label={t.specialists.titleEn}
        name="titleEn"
        defaultValue={person?.titleEn}
        maxLength={100}
      />
      <Field label={t.specialists.bio} name="bio" defaultValue={person?.bio} maxLength={1000} />
      <Field
        label={t.specialists.bioEn}
        name="bioEn"
        defaultValue={person?.bioEn}
        maxLength={1000}
      />
      <Field
        label={t.address}
        name="address"
        defaultValue={person?.address}
        maxLength={200}
        hint={t.specialists.addressHint}
      />
      <fieldset className="field">
        <legend>{t.specialists.offers}</legend>
        {services.data?.map((service) => (
          <label key={service.id} className="check">
            <input
              type="checkbox"
              name="serviceIds"
              value={service.id}
              defaultChecked={person?.serviceIds.includes(service.id)}
            />
            {pick(service.name, service.nameEn)}
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={person?.active ?? true} />
        {t.specialists.active}
      </label>
    </>
  );
}

export const readProfile = (form: FormData) => ({
  name: text(form, "name"),
  title: text(form, "title"),
  titleEn: text(form, "titleEn"),
  bio: text(form, "bio"),
  bioEn: text(form, "bioEn"),
  address: text(form, "address"),
  active: form.has("active"),
  serviceIds: form.getAll("serviceIds").map(Number),
});
