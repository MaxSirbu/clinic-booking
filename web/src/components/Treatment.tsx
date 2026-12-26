import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useVisitHistory } from "../queries.ts";
import { Area, Failure, onSubmit, text } from "./form.tsx";

/** For whoever treats the patient: what is known, and what to recommend. */
export function Treatment({ appointment: a }: { appointment: AppointmentView }) {
  const { t, pick } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const known = useVisitHistory(a.id).data;
  const canWrite = a.status === "confirmed" || a.status === "completed";
  const save = useMutation({
    mutationFn: (form: FormData) =>
      api("PUT", `/appointments/${a.id}/recommendations`, { text: text(form, "text") }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["appointments"] }),
  });

  return (
    <>
      {known && (known.notes || known.tags.length > 0) && (
        <section className="part">
          <h2>{t.treatment.notes}</h2>
          <p>
            {known.tags.map((name) => (
              <span key={name} className="tag">
                {name}
              </span>
            ))}
          </p>
          <p className="written-text">{known.notes}</p>
        </section>
      )}
      {canWrite && (
        <section className="part">
          <h2>{t.treatment.recommendations}</h2>
          <form onSubmit={onSubmit(save.mutate)} onChange={() => save.isSuccess && save.reset()}>
            <Area
              label={t.treatment.write}
              name="text"
              rows={5}
              maxLength={5000}
              defaultValue={a.recommendations}
            />
            <Failure error={save.error} />
            <button type="submit" className="button" disabled={save.isPending}>
              {save.isSuccess ? t.saved : t.save}
            </button>
          </form>
        </section>
      )}
      {known && known.visits.length > 0 && (
        <section className="part">
          <h2>{t.treatment.before}</h2>
          <ul className="history">
            {known.visits.map((visit) => (
              <li key={visit.id}>
                <span className="muted">{format.shortDate(visit.startsAt)}</span>
                <strong>
                  {pick(visit.serviceName, visit.serviceNameEn)}, {visit.specialistName}
                </strong>
                {visit.recommendations && (
                  <span className="written-text">{visit.recommendations}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
