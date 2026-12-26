import { useMutation } from "@tanstack/react-query";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useLanguage } from "../language.ts";
import { useClinic } from "../queries.ts";

/** For a patient who lost the link. It is sent only by email, which proves who is asking. */
export function FindBookings() {
  const { t } = useLanguage();
  const clinic = useClinic();
  const ask = useMutation({
    mutationFn: (form: FormData) => api("POST", "/bookings/find", { email: text(form, "email") }),
  });

  if (ask.isSuccess) {
    return (
      <Page title={t.forgot.sent} narrow>
        <p>{t.find.sentWhy}</p>
      </Page>
    );
  }
  return (
    <Page title={t.menu.myAppointments} narrow>
      {!clinic.sendsEmails && <p className="notice">{t.find.noEmails}</p>}
      <p>{t.find.why}</p>
      <form onSubmit={onSubmit(ask.mutate)}>
        <Field label={t.email} name="email" type="email" autoComplete="email" required />
        <Failure error={ask.error} />
        <button className="button" type="submit" disabled={ask.isPending}>
          {t.find.submit}
        </button>
      </form>
    </Page>
  );
}
