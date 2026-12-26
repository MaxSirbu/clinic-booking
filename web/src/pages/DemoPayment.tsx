import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router";
import { api } from "../api.ts";
import { Failure } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useLanguage } from "../language.ts";

/** Stands in for Stripe when the project runs without keys. It never asks for card details. */
export function DemoPayment() {
  const { demoPayment: t } = useLanguage().t;
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const pay = useMutation({
    mutationFn: () => api<{ appointmentId: number }>("POST", `/demo-payments/${sessionId}`),
    onSuccess: ({ appointmentId }) => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      navigate(`/appointments/${appointmentId}`, { replace: true });
    },
  });

  return (
    <Page title={t.title} narrow>
      <p>{t.why}</p>
      <Failure error={pay.error} />
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={pay.isPending}
          onClick={() => pay.mutate()}
        >
          {t.pay}
        </button>
        <button type="button" className="button quiet" onClick={() => navigate("/appointments")}>
          {t.later}
        </button>
      </div>
    </Page>
  );
}
