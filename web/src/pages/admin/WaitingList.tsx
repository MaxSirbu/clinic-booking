import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api.ts";
import { Failure, ListState } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useWaitingList } from "../../queries.ts";

export function WaitingList() {
  const { t, pick } = useLanguage();
  const format = useFormat();
  const waiting = useWaitingList();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: number) => api("DELETE", `/admin/waiting-list/${id}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["waiting-list"] }),
  });
  const short = (date: string) => format.date(date, { day: "numeric", month: "short" });

  return (
    <Page title={t.menu.waitingList}>
      <ListState query={waiting} empty={waiting.data?.length === 0}>
        {t.waiting.empty}
      </ListState>
      <Failure error={remove.error} />
      <ul className="rows wide">
        {waiting.data?.map((w) => (
          <li key={w.id}>
            <span>
              <strong>{w.patientName}</strong>
              <span className="hint">
                {" "}
                {w.patientPhone && <a href={`tel:${w.patientPhone}`}>{w.patientPhone}</a>}
              </span>
            </span>
            <span>
              {pick(w.serviceName, w.serviceNameEn)}, {w.specialistName ?? t.booking.anyone}
              <span className="hint">
                {" "}
                {short(w.from)} – {short(w.to)}
              </span>
            </span>
            <span className={`status ${w.notifiedAt ? "sent" : "pending"}`}>
              {w.notifiedAt ? t.waiting.told : t.waiting.waits}
            </span>
            <button type="button" className="link" onClick={() => remove.mutate(w.id)}>
              {t.remove}
            </button>
          </li>
        ))}
      </ul>
    </Page>
  );
}
