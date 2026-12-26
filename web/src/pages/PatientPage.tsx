import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router";
import type { PatientCard } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { AppointmentRows } from "../components/AppointmentRows.tsx";
import { Confirm } from "../components/Confirm.tsx";
import { Area, Failure, Field, ListState, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { PatientFields, readPatient } from "../components/PatientFields.tsx";
import { PatientPackages } from "../components/PatientPackages.tsx";
import { useLanguage } from "../language.ts";
import { useMe, usePatient } from "../queries.ts";

export function PatientPage() {
  const { t } = useLanguage();
  const { id = "" } = useParams();
  const patient = usePatient(id);
  const card = patient.data;

  return (
    <Page title={card ? `${card.firstName} ${card.lastName}` : t.appointment.patient}>
      <ListState query={patient}>{null}</ListState>
      {card && (
        <div className="sections">
          <div>
            <Details key={card.id} card={card} />
          </div>
          <div>
            <PatientPackages card={card} />
            <section>
              <h2>{t.patients.appointments}</h2>
              {card.appointments.length === 0 && <p className="muted">{t.patients.none}</p>}
              <AppointmentRows appointments={card.appointments} />
            </section>
          </div>
        </div>
      )}
    </Page>
  );
}

function Details({ card }: { card: PatientCard }) {
  const { t } = useLanguage();
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["patients"] });

  const save = useMutation({
    mutationFn: (form: FormData) => {
      const patient = readPatient(form);
      return api("PUT", `/admin/patients/${card.id}`, {
        ...patient,
        email: patient.email || null,
        notes: text(form, "notes"),
        tags: text(form, "tags")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      });
    },
    onSuccess: refresh,
  });
  const erase = useMutation({
    mutationFn: () => api("POST", `/admin/patients/${card.id}/erase`),
    onSuccess: () => {
      refresh();
      navigate("/patients", { replace: true });
    },
  });

  return (
    <section>
      <h2>{t.patients.details}</h2>
      <form onSubmit={onSubmit(save.mutate)} onChange={() => save.isSuccess && save.reset()}>
        <PatientFields patient={card} emailOptional />
        <Field
          label={t.patients.tags}
          name="tags"
          hint={t.patients.tagsHint}
          defaultValue={card.tags.join(", ")}
        />
        <Area
          label={t.patients.notes}
          name="notes"
          rows={5}
          maxLength={5000}
          defaultValue={card.notes}
        />
        <p className="hint">{t.patients.notesHint}</p>
        <Failure error={save.error ?? erase.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={save.isPending}>
            {save.isSuccess ? t.saved : t.save}
          </button>
          {me?.role === "admin" && (
            <Confirm
              button={t.patients.erase}
              question={t.patients.eraseQuestion}
              yes={t.patients.eraseYes}
              no={t.cancel}
              disabled={erase.isPending}
              onYes={() => erase.mutate()}
            >
              <p>{t.patients.eraseWhy}</p>
            </Confirm>
          )}
        </div>
      </form>
    </section>
  );
}
