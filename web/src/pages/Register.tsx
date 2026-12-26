import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import type { UserView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useLanguage } from "../language.ts";
import { meQuery, useMe } from "../queries.ts";
import { useWayBack } from "./SignIn.tsx";

export function Register() {
  const { t } = useLanguage();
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
    <Page title={t.register.title} narrow>
      <p>{t.register.why}</p>
      <form onSubmit={onSubmit(register.mutate)}>
        <Field label={t.fullName} name="fullName" autoComplete="name" minLength={2} required />
        <Field label={t.email} name="email" type="email" autoComplete="email" required />
        <Field
          label={t.register.phone}
          name="phone"
          type="tel"
          autoComplete="tel"
          pattern="\+?[0-9 ]{6,20}"
          hint={t.register.phoneHint}
        />
        <Field
          label={t.password}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          hint={t.register.passwordHint}
        />
        <Failure error={register.error} />
        <button className="button" type="submit" disabled={register.isPending}>
          {t.register.submit}
        </button>
      </form>
      <p>
        {t.register.haveAccount}{" "}
        <Link to="/sign-in" state={location.state}>
          {t.menu.signIn}
        </Link>
      </p>
    </Page>
  );
}
