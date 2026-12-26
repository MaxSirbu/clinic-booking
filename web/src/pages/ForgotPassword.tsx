import { useMutation } from "@tanstack/react-query";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useLanguage } from "../language.ts";

export function ForgotPassword() {
  const { t } = useLanguage();
  const ask = useMutation({
    mutationFn: (form: FormData) =>
      api("POST", "/auth/forgot-password", { email: text(form, "email") }),
  });

  if (ask.isSuccess) {
    return (
      <Page title={t.forgot.sent} narrow>
        <p>{t.forgot.sentWhy}</p>
      </Page>
    );
  }
  return (
    <Page title={t.signIn.forgot} narrow>
      <p>{t.forgot.why}</p>
      <form onSubmit={onSubmit(ask.mutate)}>
        <Field label={t.email} name="email" type="email" autoComplete="email" required />
        <Failure error={ask.error} />
        <button className="button" type="submit" disabled={ask.isPending}>
          {t.forgot.submit}
        </button>
      </form>
    </Page>
  );
}
