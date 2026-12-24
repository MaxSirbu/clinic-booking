import { type ReactNode, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import type { UserView } from "../../server/src/schemas.ts";
import { Layout } from "./components/Layout.tsx";
import { Page } from "./components/Page.tsx";
import { Agenda } from "./pages/Agenda.tsx";
import { AppointmentPage } from "./pages/AppointmentPage.tsx";
import { Emails } from "./pages/admin/Emails.tsx";
import { Refunds } from "./pages/admin/Refunds.tsx";
import { Services } from "./pages/admin/Services.tsx";
import { SpecialistPage } from "./pages/admin/SpecialistPage.tsx";
import { Specialists } from "./pages/admin/Specialists.tsx";
import { Booking } from "./pages/Booking.tsx";
import { ChoosePassword } from "./pages/ChoosePassword.tsx";
import { DemoPayment } from "./pages/DemoPayment.tsx";
import { ForgotPassword } from "./pages/ForgotPassword.tsx";
import { MyAppointments } from "./pages/MyAppointments.tsx";
import { Register } from "./pages/Register.tsx";
import { SignIn, type WayBack } from "./pages/SignIn.tsx";
import { useMe } from "./queries.ts";

/**
 * Hides pages from people who cannot use them. This is only for comfort:
 * the server checks every request again.
 */
function Only(props: { roles?: UserView["role"][]; children: ReactNode }) {
  const me = useMe();
  // Who was here before signing out. The page is theirs, so nobody else is sent back to it.
  const [owner] = useState(me);
  const { pathname } = useLocation();
  if (!me) {
    const wayBack: WayBack = { page: pathname, ownerId: owner?.id };
    return <Navigate to="/intrare" replace state={wayBack} />;
  }
  if (props.roles && !props.roles.includes(me.role)) return <NotFound />;
  return props.children;
}

function NotFound() {
  return (
    <Page title="Pagina nu există" narrow>
      <p>Adresa este greșită sau pagina nu este pentru contul dumneavoastră.</p>
      <Link className="button" to="/">
        Mergeți la început
      </Link>
    </Page>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Booking />} />
        <Route path="/intrare" element={<SignIn />} />
        <Route path="/cont-nou" element={<Register />} />
        <Route path="/parola-uitata" element={<ForgotPassword />} />
        <Route path="/parola-noua" element={<ChoosePassword />} />
        <Route
          path="/programari"
          element={
            <Only roles={["patient"]}>
              <MyAppointments />
            </Only>
          }
        />
        <Route
          path="/programari/:id"
          element={
            <Only>
              <AppointmentPage />
            </Only>
          }
        />
        <Route
          path="/plata-demo/:sessionId"
          element={
            <Only roles={["patient"]}>
              <DemoPayment />
            </Only>
          }
        />
        <Route
          path="/agenda"
          element={
            <Only roles={["specialist", "admin"]}>
              <Agenda />
            </Only>
          }
        />
        <Route
          path="/administrare"
          element={
            <Only roles={["admin"]}>
              <Outlet />
            </Only>
          }
        >
          <Route path="servicii" element={<Services />} />
          <Route path="specialisti" element={<Specialists />} />
          <Route path="specialisti/:id" element={<SpecialistPage />} />
          <Route path="returnari" element={<Refunds />} />
          <Route path="emailuri" element={<Emails />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
