import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { api } from "../api.ts";
import { clearDraft } from "../draft.ts";
import { meQuery, useClinic, useMe } from "../queries.ts";

const LINKS = {
  visitor: [["/", "Programare nouă"]],
  patient: [
    ["/", "Programare nouă"],
    ["/programari", "Programările mele"],
  ],
  specialist: [["/agenda", "Agenda mea"]],
  admin: [
    ["/agenda", "Agenda"],
    ["/", "Programare nouă"],
    ["/administrare/specialisti", "Specialiști"],
    ["/administrare/servicii", "Servicii"],
    ["/administrare/returnari", "Returnări"],
    ["/administrare/emailuri", "Emailuri"],
  ],
} as const;

export function Layout() {
  const clinic = useClinic();
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const signOut = useMutation({
    mutationFn: () => api("POST", "/auth/logout"),
    onSuccess: () => {
      // Nothing about this person may stay behind on a shared computer.
      clearDraft();
      queryClient.setQueryData(meQuery.queryKey, null);
      queryClient.removeQueries({
        predicate: (query) => !["me", "clinic"].includes(String(query.queryKey[0])),
      });
      navigate("/");
    },
  });

  return (
    <>
      <a className="skip" href="#content">
        Treceți la conținut
      </a>
      <header className="top">
        <Link to="/" className="brand">
          <img src="/icon.svg" alt="" width="32" height="32" />
          {clinic.name}
        </Link>
        <nav aria-label="Principal">
          {LINKS[me?.role ?? "visitor"].map(([to, label]) => (
            <NavLink key={to} to={to} end>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="account">
          {me ? (
            <>
              <span>{me.fullName}</span>
              <button type="button" className="link" onClick={() => signOut.mutate()}>
                Ieșiți
              </button>
            </>
          ) : (
            <NavLink to="/intrare">Intrați în cont</NavLink>
          )}
        </div>
      </header>
      <div id="content">
        <Outlet />
      </div>
    </>
  );
}
