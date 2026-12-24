import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import type { UserView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { Failure, Field, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { meQuery, useMe } from "../queries.ts";

export type WayBack = { page: string; ownerId?: number };

/** Where to go after signing in: back to the page that asked for it, or to the usual one. */
export function useWayBack(): (user: UserView) => string {
  const back = useLocation().state as WayBack | null;
  return (user) => {
    if (back && (back.ownerId ?? user.id) === user.id) return back.page;
    return user.role === "patient" ? "/programari" : "/agenda";
  };
}

export function SignIn() {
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
    <Page title="Intrați în cont" narrow>
      <form onSubmit={onSubmit(signIn.mutate)}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Parola"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Failure error={signIn.error} />
        <button className="button" type="submit" disabled={signIn.isPending}>
          Intrați în cont
        </button>
      </form>
      <p>
        <Link to="/parola-uitata">Ați uitat parola?</Link>
      </p>
      <p>
        Sunteți la prima programare?{" "}
        <Link to="/cont-nou" state={location.state}>
          Creați un cont
        </Link>
      </p>
    </Page>
  );
}
