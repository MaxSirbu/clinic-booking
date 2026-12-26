import "@fontsource-variable/atkinson-hyperlegible-next";
import "./styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App.tsx";
import { ApiError } from "./api.ts";
import { ErrorPage } from "./components/ErrorPage.tsx";
import { currentTexts } from "./language.ts";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Trying again helps when the server is unreachable, not when it said no.
      retry: (failures, error) =>
        failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorPage>
          <Suspense fallback={<p className="loading">{currentTexts().loading}</p>}>
            <App />
          </Suspense>
        </ErrorPage>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
