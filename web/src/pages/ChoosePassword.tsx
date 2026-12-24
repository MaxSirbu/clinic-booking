import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api.ts";
import { Failure, Field, onSubmit } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { meQuery } from "../queries.ts";

export function ChoosePassword() {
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
      <Page title="Parola este salvată" narrow>
        <p>Puteți intra în cont cu parola nouă.</p>
        <Link className="button" to="/intrare">
          Intrați în cont
        </Link>
      </Page>
    );
  }
  return (
    <Page title="Alegeți parola" narrow>
      <form onSubmit={onSubmit(choose.mutate)}>
        <Field
          label="Parola nouă"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          hint="Cel puțin 10 caractere."
        />
        <Failure error={choose.error} />
        <button className="button" type="submit" disabled={choose.isPending}>
          Salvați parola
        </button>
      </form>
    </Page>
  );
}
