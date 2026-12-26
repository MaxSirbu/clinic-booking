import { useMutation, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { PatientList } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { useLanguage } from "../language.ts";
import { Failure, Field, onSubmit } from "./form.tsx";
import { Modal } from "./Modal.tsx";
import { PatientFields, readPatient } from "./PatientFields.tsx";

export type PickedPatient = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
};

/** For the reception: finds the patient the appointment is for, or adds a new one. */
export function PatientPicker(props: {
  value: PickedPatient | null;
  onChange: (patient: PickedPatient | null) => void;
}) {
  const { t } = useLanguage();
  const [typed, setTyped] = useState("");
  const [adding, setAdding] = useState(false);
  const search = useDeferredValue(typed.trim());
  const { data, error } = useQuery({
    queryKey: ["patients", "search", search],
    queryFn: async () =>
      (
        await api<PatientList>("GET", `/admin/patients?search=${encodeURIComponent(search)}`)
      ).patients.slice(0, 10),
    enabled: search.length >= 2 && !props.value,
    placeholderData: (previous) => previous,
  });

  if (props.value) {
    return (
      <p>
        <strong>{props.value.name}</strong>, {props.value.phone ?? props.value.email}{" "}
        <button type="button" className="link" onClick={() => props.onChange(null)}>
          {t.patient.change}
        </button>
      </p>
    );
  }
  return (
    <>
      <Field
        label={t.patient.search}
        hint={t.patient.searchHint}
        type="search"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <Failure error={error} />
      {search.length >= 2 && data?.length === 0 && <p className="muted">{t.patient.nobody}</p>}
      <ul className="options">
        {search.length >= 2 &&
          data?.map((patient) => (
            <li key={patient.id}>
              <button type="button" className="option" onClick={() => props.onChange(patient)}>
                <strong>{patient.name}</strong>
                <span>{[patient.phone, patient.email].filter(Boolean).join(", ")}</span>
              </button>
            </li>
          ))}
      </ul>
      <p>
        <button type="button" className="link" onClick={() => setAdding(true)}>
          {t.patient.add}
        </button>
      </p>
      {adding && (
        <NewPatient
          onClose={() => setAdding(false)}
          onAdded={(patient) => {
            setAdding(false);
            props.onChange(patient);
          }}
        />
      )}
    </>
  );
}

export function NewPatient(props: {
  onClose: () => void;
  onAdded: (patient: PickedPatient) => void;
}) {
  const { t } = useLanguage();
  const add = useMutation({
    mutationFn: async (form: FormData) => {
      const patient = readPatient(form);
      const email = patient.email || null;
      const { id } = await api<{ id: number }>("POST", "/admin/patients", { ...patient, email });
      return { id, name: `${patient.firstName} ${patient.lastName}`, email, phone: patient.phone };
    },
    onSuccess: props.onAdded,
  });
  return (
    <Modal title={t.patient.new} onClose={props.onClose}>
      <form onSubmit={onSubmit(add.mutate)}>
        <PatientFields emailOptional />
        <Failure error={add.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={add.isPending}>
            {t.add}
          </button>
          <button type="button" className="button quiet" onClick={props.onClose}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
