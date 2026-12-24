import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import type { UserView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { meQuery, useMe } from "../queries.ts";
import { useWayBack } from "./SignIn.tsx";

export function Register() {
  const me = useMe();
  const location = useLocation();
  const wayBack = useWayBack();
  const queryClient = useQueryClient();

  const register = useMutation({
    mutationFn: (form: FormData) =>
      api<UserView>("POST", "/auth/register", {
        fullName: text(form, "fullName"),
        email: text(form, "email"),
        phone: text(form, "phone") || undefined,
        password: String(form.get("password")),
      }),
    onSuccess: (user) => queryClient.setQueryData(meQuery.queryKey, user),
  });

  if (me) return <Navigate to={wayBack(me)} replace />;
  return (
    <Page title="Creați un cont" narrow>
      <p>Aveți nevoie de cont ca să vedeți și să anulați programările.</p>
      <form onSubmit={onSubmit(register.mutate)}>
        <Field label="Nume și prenume" name="fullName" autoComplete="name" minLength={2} required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Telefon (opțional)"
          name="phone"
          type="tel"
          autoComplete="tel"
          pattern="\+?[0-9 ]{6,20}"
          hint="Ca să vă putem suna dacă se schimbă ceva."
        />
        <Field
          label="Parola"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          hint="Cel puțin 10 caractere. Câteva cuvinte la întâmplare sunt o alegere bună."
        />
        <Failure error={register.error} />
        <button className="button" type="submit" disabled={register.isPending}>
          Creați contul
        </button>
      </form>
      <p>
        Aveți deja cont?{" "}
        <Link to="/intrare" state={location.state}>
          Intrați în cont
        </Link>
      </p>
    </Page>
  );
}
