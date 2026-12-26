import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import type { UserView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useLanguage } from "../language.ts";
import { meQuery, useMe } from "../queries.ts";

export type WayBack = { page: string; ownerId?: number };

/** Where to go after signing in: back to the page that asked for it, or to the usual one. */
export function useWayBack(): (user: UserView) => string {
  const back = useLocation().state as WayBack | null;
  return (user) => {
    if (back && (back.ownerId ?? user.id) === user.id) return back.page;
    return user.role === "patient" ? "/appointments" : "/agenda";
  };
}

export function SignIn() {
  const { t } = useLanguage();
  const me = useMe();
  const location = useLocation();
  const wayBack = useWayBack();
  const queryClient = useQueryClient();

  const signIn = useMutation({
    mutationFn: (form: FormData) =>
      api<UserView>("POST", "/auth/login", {
        email: text(form, "email"),
        password: String(form.get("password")),
      }),
    onSuccess: (user) => queryClient.setQueryData(meQuery.queryKey, user),
  });

  if (me) return <Navigate to={wayBack(me)} replace />;
  return (
    <Page title={t.menu.signIn} narrow>
      <form onSubmit={onSubmit(signIn.mutate)}>
        <Field label={t.email} name="email" type="email" autoComplete="email" required />
        <Field
          label={t.password}
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Failure error={signIn.error} />
        <button className="button" type="submit" disabled={signIn.isPending}>
          {t.menu.signIn}
        </button>
      </form>
      <p>
        <Link to="/forgot-password">{t.signIn.forgot}</Link>
      </p>
      <p>
        {t.signIn.firstTime}{" "}
        <Link to="/register" state={location.state}>
          {t.signIn.register}
        </Link>
      </p>
    </Page>
  );
}
