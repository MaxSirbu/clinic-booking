import { useMutation } from "@tanstack/react-query";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";

export function ForgotPassword() {
  const ask = useMutation({
    mutationFn: (form: FormData) =>
      api("POST", "/auth/forgot-password", { email: text(form, "email") }),
  });

  if (ask.isSuccess) {
    return (
      <Page title="Verificați emailul" narrow>
        <p>
          Dacă există un cont cu acest email, veți primi un link pentru alegerea unei parole noi.
          Linkul este valabil o oră.
        </p>
      </Page>
    );
  }
  return (
    <Page title="Ați uitat parola?" narrow>
      <p>Scrieți emailul contului și vă trimitem un link pentru o parolă nouă.</p>
      <form onSubmit={onSubmit(ask.mutate)}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Failure error={ask.error} />
        <button className="button" type="submit" disabled={ask.isPending}>
          Trimiteți linkul
        </button>
      </form>
    </Page>
  );
}
