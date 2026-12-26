import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api.ts";
import { Failure, Field, onSubmit } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useLanguage } from "../language.ts";
import { meQuery } from "../queries.ts";

export function ChoosePassword() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  // The token stays out of the page's address after this, so it is not kept in the history.
  const [token] = useState(() => window.location.hash.slice(1));

  const choose = useMutation({
    mutationFn: (form: FormData) =>
      api("POST", "/auth/choose-password", { token, password: String(form.get("password")) }),
    onSuccess: () => {
      window.history.replaceState(null, "", window.location.pathname);
      queryClient.setQueryData(meQuery.queryKey, null);
    },
  });

  if (choose.isSuccess) {
    return (
      <Page title={t.choosePassword.saved} narrow>
        <p>{t.choosePassword.savedWhy}</p>
        <Link className="button" to="/sign-in">
          {t.menu.signIn}
        </Link>
      </Page>
    );
  }
  return (
    <Page title={t.choosePassword.title} narrow>
      <form onSubmit={onSubmit(choose.mutate)}>
        <Field
          label={t.choosePassword.label}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          hint={t.choosePassword.hint}
        />
        <Failure error={choose.error} />
        <button className="button" type="submit" disabled={choose.isPending}>
          {t.choosePassword.submit}
        </button>
      </form>
    </Page>
  );
}
