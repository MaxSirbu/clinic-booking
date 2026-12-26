import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../../api.ts";
import { Failure, ListState } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useRefunds } from "../../queries.ts";

export function Refunds() {
  const { refunds: t } = useLanguage().t;
  const refunds = useRefunds();
  const format = useFormat();
  const queryClient = useQueryClient();
  const done = useMutation({
    mutationFn: (id: number) => api("POST", `/admin/refunds/${id}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["appointments"] }),
  });

  return (
    <Page title={t.title}>
      <p>{t.how}</p>
      <ListState query={refunds} empty={refunds.data?.length === 0}>
        {t.empty}
      </ListState>
      <Failure error={done.error} />
      {refunds.data && refunds.data.length > 0 && (
        <ul className="rows">
          {refunds.data.map((a) => (
            <li key={a.id}>
              <Link to={`/appointments/${a.id}`}>{a.patientName}</Link>
              <span>
                {format.money(a.depositCents)}, {t.appointmentOn(format.day(a.startsAt))}
              </span>
              <button
                type="button"
                className="button quiet"
                disabled={done.isPending}
                onClick={() => done.mutate(a.id)}
              >
                {t.done}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
