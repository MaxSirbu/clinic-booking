import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import type { Language } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { clearDraft } from "../draft.ts";
import { chooseLanguage, useLanguage } from "../language.ts";
import { meQuery, useClinic, useMe } from "../queries.ts";

const LINKS = {
  visitor: [
    ["/", "newAppointment"],
    ["/my-appointments", "myAppointments"],
  ],
  specialist: [["/agenda", "myAgenda"]],
  reception: [
    ["/agenda", "agenda"],
    ["/", "newAppointment"],
    ["/patients", "patients"],
    ["/waiting-list", "waitingList"],
  ],
  admin: [
    ["/agenda", "agenda"],
    ["/", "newAppointment"],
    ["/patients", "patients"],
    ["/waiting-list", "waitingList"],
    ["/admin/finance", "money"],
    ["/admin/reports", "reports"],
    ["/admin/specialists", "clinic"],
  ],
} as const;

/** Pages that belong together, shown as a second row. The first one is in the main menu. */
const SECTIONS = [
  [
    ["/admin/finance", "finance"],
    ["/admin/payroll", "payroll"],
    ["/admin/packages", "packages"],
    ["/admin/refunds", "refunds"],
  ],
  [
    ["/admin/reports", "reports"],
    ["/admin/reviews", "reviews"],
  ],
  [
    ["/admin/specialists", "specialists"],
    ["/admin/services", "services"],
    ["/admin/stock", "stock"],
    ["/admin/team", "team"],
    ["/admin/emails", "emails"],
  ],
] as const;

export function Layout() {
  const clinic = useClinic();
  const me = useMe();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const section =
    me?.role === "admin"
      ? SECTIONS.find((pages) => pages.some(([path]) => pathname.startsWith(path)))
      : undefined;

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
      <meta name="description" content={t.description} />
      <a className="skip" href="#content">
        {t.menu.skip}
      </a>
      <header className="top">
        <Link to="/" className="brand">
          <img src="/icon.svg" alt="" width="32" height="32" />
          {clinic.name}
        </Link>
        <nav aria-label={t.menu.label}>
          {LINKS[me?.role ?? "visitor"].map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) => (isActive || section?.[0][0] === to ? "active" : "")}
            >
              {t.menu[label]}
            </NavLink>
          ))}
        </nav>
        <div className="account">
          <LanguageButton signedIn={me !== null} />
          {me ? (
            <>
              <span>{me.fullName}</span>
              <button type="button" className="link" onClick={() => signOut.mutate()}>
                {t.menu.signOut}
              </button>
            </>
          ) : (
            <NavLink to="/sign-in">{t.menu.signIn}</NavLink>
          )}
        </div>
      </header>
      {section && (
        <nav className="tabs" aria-label={t.menu.section}>
          {section.map(([to, label]) => (
            <NavLink key={to} to={to}>
              {t.menu[label]}
            </NavLink>
          ))}
        </nav>
      )}
      <div id="content">
        <Outlet />
      </div>
    </>
  );
}

/** Shows the website in the other language. */
function LanguageButton({ signedIn }: { signedIn: boolean }) {
  const { language } = useLanguage();
  const other = language === "en" ? "ro" : "en";
  // The emails to colleagues follow the choice too, so the server has to know it.
  const save = useMutation({
    mutationFn: (language: Language) => api("PUT", "/auth/language", { language }),
  });
  return (
    <button
      type="button"
      className="link"
      lang={other}
      onClick={() => {
        chooseLanguage(other);
        if (signedIn) save.mutate(other);
      }}
    >
      {other === "en" ? "English" : "Română"}
    </button>
  );
}
