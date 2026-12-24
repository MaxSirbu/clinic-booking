import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { PatientView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { Failure, Field } from "./form.tsx";

/** For the reception: finds the patient the appointment is for. */
export function PatientPicker(props: {
  value: PatientView | null;
  onChange: (patient: PatientView | null) => void;
}) {
  const [typed, setTyped] = useState("");
  const search = useDeferredValue(typed.trim());
  const { data, error } = useQuery({
    queryKey: ["admin", "patients", search],
    queryFn: () =>
      api<PatientView[]>("GET", `/admin/patients?search=${encodeURIComponent(search)}`),
    enabled: search.length >= 2 && !props.value,
    placeholderData: (previous) => previous,
  });

  if (props.value) {
    return (
      <p>
        <strong>{props.value.name}</strong>, {props.value.email}{" "}
        <button type="button" className="link" onClick={() => props.onChange(null)}>
          Schimbați
        </button>
      </p>
    );
  }
  return (
    <>
      <Field
        label="Căutați pacientul"
        hint="Nume, email sau telefon. Pacientul are nevoie de un cont."
        type="search"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <Failure error={error} />
      {search.length >= 2 && data?.length === 0 && <p className="muted">Nu am găsit pe nimeni.</p>}
      <ul className="options">
        {search.length >= 2 &&
          data?.map((patient) => (
            <li key={patient.id}>
              <button type="button" className="option" onClick={() => props.onChange(patient)}>
                <strong>{patient.name}</strong>
                <span>{patient.email}</span>
              </button>
            </li>
          ))}
      </ul>
    </>
  );
}
