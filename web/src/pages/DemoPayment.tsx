import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router";
import { api } from "../api.ts";
import { Failure } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";

/** Stands in for Stripe when the project runs without keys. It never asks for card details. */
export function DemoPayment() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const pay = useMutation({
    mutationFn: () => api<{ appointmentId: number }>("POST", `/demo-payments/${sessionId}`),
    onSuccess: ({ appointmentId }) => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      navigate(`/programari/${appointmentId}`, { replace: true });
    },
  });

  return (
    <Page title="Plată de probă" narrow>
      <p>
        Aceasta este o demonstrație. Nu se plătește nimic și nu este nevoie de card. Pe un site
        real, aici s-ar deschide pagina de plată.
      </p>
      <Failure error={pay.error} />
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={pay.isPending}
          onClick={() => pay.mutate()}
        >
          Simulați plata
        </button>
        <button type="button" className="button quiet" onClick={() => navigate("/programari")}>
          Plătiți mai târziu
        </button>
      </div>
    </Page>
  );
}
