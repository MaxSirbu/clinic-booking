import { Link, Route, Routes } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { Page } from "./components/Page.tsx";
import { ChoosePassword } from "./pages/ChoosePassword.tsx";
import { ForgotPassword } from "./pages/ForgotPassword.tsx";
import { Register } from "./pages/Register.tsx";
import { SignIn } from "./pages/SignIn.tsx";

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
        <Route path="/intrare" element={<SignIn />} />
        <Route path="/cont-nou" element={<Register />} />
        <Route path="/parola-uitata" element={<ForgotPassword />} />
        <Route path="/parola-noua" element={<ChoosePassword />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
