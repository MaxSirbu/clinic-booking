import { type ReactNode, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import type { UserView } from "../../server/src/schemas.ts";
import { Layout } from "./components/Layout.tsx";
import { Page } from "./components/Page.tsx";
import { useLanguage } from "./language.ts";
import { Agenda } from "./pages/Agenda.tsx";
import { AppointmentPage } from "./pages/AppointmentPage.tsx";
import { Emails } from "./pages/admin/Emails.tsx";
import { Finance } from "./pages/admin/Finance.tsx";
import { Packages } from "./pages/admin/Packages.tsx";
import { Payroll } from "./pages/admin/Payroll.tsx";
import { Refunds } from "./pages/admin/Refunds.tsx";
import { Reports } from "./pages/admin/Reports.tsx";
import { Reviews } from "./pages/admin/Reviews.tsx";
import { Services } from "./pages/admin/Services.tsx";
import { SpecialistPage } from "./pages/admin/SpecialistPage.tsx";
import { Specialists } from "./pages/admin/Specialists.tsx";
import { Stock } from "./pages/admin/Stock.tsx";
import { Team } from "./pages/admin/Team.tsx";
import { WaitingList } from "./pages/admin/WaitingList.tsx";
import { Booking } from "./pages/Booking.tsx";
import { BookingPage } from "./pages/BookingPage.tsx";
import { ChoosePassword } from "./pages/ChoosePassword.tsx";
import { DemoPayment } from "./pages/DemoPayment.tsx";
import { FindBookings } from "./pages/FindBookings.tsx";
import { ForgotPassword } from "./pages/ForgotPassword.tsx";
import { PatientPage } from "./pages/PatientPage.tsx";
import { Patients } from "./pages/Patients.tsx";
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
    return <Navigate to="/sign-in" replace state={wayBack} />;
  }
  if (props.roles && !props.roles.includes(me.role)) return <NotFound />;
  return props.children;
}

function NotFound() {
  const { t } = useLanguage();
  return (
    <Page title={t.errors.notFound} narrow>
      <p>{t.errors.notFoundWhy}</p>
      <Link className="button" to="/">
        {t.errors.goToStart}
      </Link>
    </Page>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Booking />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/new-password" element={<ChoosePassword />} />
        <Route path="/my-appointments" element={<FindBookings />} />
        <Route path="/appointment/:key" element={<BookingPage />} />
        <Route path="/demo-payment/:sessionId" element={<DemoPayment />} />
        <Route
          path="/appointments/:id"
          element={
            <Only>
              <AppointmentPage />
            </Only>
          }
        />
        <Route
          path="/agenda"
          element={
            <Only>
              <Agenda />
            </Only>
          }
        />
        <Route
          element={
            <Only roles={["reception", "admin"]}>
              <Outlet />
            </Only>
          }
        >
          <Route path="/patients" element={<Patients />} />
          <Route path="/patients/:id" element={<PatientPage />} />
          <Route path="/waiting-list" element={<WaitingList />} />
        </Route>
        <Route
          path="/admin"
          element={
            <Only roles={["admin"]}>
              <Outlet />
            </Only>
          }
        >
          <Route path="services" element={<Services />} />
          <Route path="specialists" element={<Specialists />} />
          <Route path="specialists/:id" element={<SpecialistPage />} />
          <Route path="finance" element={<Finance />} />
          <Route path="payroll" element={<Payroll />} />
          <Route path="packages" element={<Packages />} />
          <Route path="reports" element={<Reports />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="stock" element={<Stock />} />
          <Route path="team" element={<Team />} />
          <Route path="refunds" element={<Refunds />} />
          <Route path="emails" element={<Emails />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
