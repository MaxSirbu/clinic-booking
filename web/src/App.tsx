import type { ReactNode } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router";
import type { UserView } from "../../server/src/schemas.ts";
import { Layout } from "./components/Layout.tsx";
import { Page } from "./components/Page.tsx";
import { AppointmentPage } from "./pages/AppointmentPage.tsx";
import { Booking } from "./pages/Booking.tsx";
import { ChoosePassword } from "./pages/ChoosePassword.tsx";
import { DemoPayment } from "./pages/DemoPayment.tsx";
import { ForgotPassword } from "./pages/ForgotPassword.tsx";
import { MyAppointments } from "./pages/MyAppointments.tsx";
import { Register } from "./pages/Register.tsx";
import { SignIn } from "./pages/SignIn.tsx";
import { useMe } from "./queries.ts";

/**
 * Hides pages from people who cannot use them. This is only for comfort:
 * the server checks every request again.
 */
function Only(props: { roles?: UserView["role"][]; children: ReactNode }) {
  const me = useMe();
  const { pathname } = useLocation();
  if (!me) return <Navigate to="/intrare" replace state={{ back: pathname }} />;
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
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
