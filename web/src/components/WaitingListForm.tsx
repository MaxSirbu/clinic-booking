import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api.ts";
import { addDays, useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useClinic } from "../queries.ts";
import { Failure, Field, onSubmit, text } from "./form.tsx";
import { Modal } from "./Modal.tsx";
import { PatientFields, readPatient } from "./PatientFields.tsx";

/** For a patient who found no suitable time. */
export function WaitingListForm(props: { serviceId: number; specialistId: number | null }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="muted">
        {t.waiting.question}{" "}
        <button type="button" className="link" onClick={() => setOpen(true)}>
          {t.waiting.join}
        </button>
      </p>
      {open && <WaitingWindow {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function WaitingWindow(props: {
  serviceId: number;
  specialistId: number | null;
  onClose: () => void;
}) {
  const { serviceId, specialistId, onClose } = props;
  const { t } = useLanguage();
  const clinic = useClinic();
  const today = useFormat().today();
  const join = useMutation({
    mutationFn: (form: FormData) =>
      api("POST", "/waiting-list", {
        serviceId,
        specialistId,
        from: text(form, "from"),
        to: text(form, "to"),
        patient: readPatient(form),
        consent: form.has("consent"),
      }),
  });

  if (join.isSuccess) {
    return (
      <Modal title={t.waiting.joined} onClose={onClose}>
        <p>{t.waiting.joinedWhy}</p>
        <button type="button" className="button" onClick={onClose}>
          {t.close}
        </button>
      </Modal>
    );
  }
  return (
    <Modal title={t.waiting.title} onClose={onClose}>
      <p>{t.waiting.why}</p>
      {clinic.demo && <p className="notice">{t.contact.demo}</p>}
      <form onSubmit={onSubmit(join.mutate)}>
        <div className="fields">
          <Field
            label={t.waiting.from}
            name="from"
            type="date"
            min={today}
            max={addDays(today, 60)}
            defaultValue={today}
            required
          />
          <Field
            label={t.waiting.to}
            name="to"
            type="date"
            min={today}
            max={addDays(today, 60)}
            defaultValue={addDays(today, 14)}
            required
          />
        </div>
        <PatientFields />
        <label className="check">
          <input type="checkbox" name="consent" required />
          {t.waiting.consent}
        </label>
        <Failure error={join.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={join.isPending}>
            {t.waiting.join}
          </button>
          <button type="button" className="button quiet" onClick={onClose}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
