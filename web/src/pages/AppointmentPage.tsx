import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { AppointmentCard, stampOf } from "../components/AppointmentCard.tsx";
import { Confirm } from "../components/Confirm.tsx";
import { DepositNote } from "../components/DepositNote.tsx";
import { Failure, ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useAppointment } from "../queries.ts";

export function AppointmentPage() {
  const { t } = useLanguage();
  const { id = "" } = useParams();
  const appointment = useAppointment(id);

  return (
    <Page title={t.appointment.title} narrow>
      <ListState query={appointment}>{null}</ListState>
      {appointment.data && <Details appointment={appointment.data} />}
    </Page>
  );
}

function Details({ appointment: a }: { appointment: AppointmentView }) {
  const { t, pick } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const started = Date.parse(a.startsAt) <= Date.now();
  const active = a.status === "confirmed" || a.status === "awaiting_payment";

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["appointments"] });
    queryClient.invalidateQueries({ queryKey: ["availability"] });
  };
  const cancel = useMutation({
    mutationFn: () => api("POST", `/appointments/${a.id}/cancel`),
    onSettled: refresh,
  });
  const record = useMutation({
    mutationFn: (outcome: "completed" | "no_show") =>
      api("POST", `/appointments/${a.id}/outcome`, { outcome }),
    onSettled: refresh,
  });

  const lines = [
    { label: t.appointment.patient, value: a.patientName },
    { label: t.contact.phone, value: a.patientPhone ?? t.appointment.notGiven },
    { label: t.email, value: a.patientEmail ?? t.appointment.notGiven },
    ...(a.patientNote ? [{ label: t.contact.note, value: a.patientNote }] : []),
    { label: t.service, value: pick(a.serviceName, a.serviceNameEn) },
    { label: t.specialist, value: a.specialistName },
    ...(a.address ? [{ label: t.address, value: a.address }] : []),
    { label: t.price, value: format.money(a.priceCents) },
  ];

  return (
    <>
      <AppointmentCard
        day={format.day(a.startsAt)}
        hours={`${format.time(a.startsAt)} – ${format.time(a.endsAt)}`}
        lines={lines}
        stamp={stampOf(a.status, t.status)}
      >
        <DepositNote appointment={a} />
      </AppointmentCard>

      <Failure error={cancel.error ?? record.error} />
      <div className="actions">
        {started && ["confirmed", "completed", "no_show"].includes(a.status) && (
          <>
            <button
              type="button"
              className="button"
              disabled={record.isPending || a.status === "completed"}
              onClick={() => record.mutate("completed")}
            >
              {t.appointment.came}
            </button>
            <button
              type="button"
              className="button quiet"
              disabled={record.isPending || a.status === "no_show"}
              onClick={() => record.mutate("no_show")}
            >
              {t.appointment.didNotCome}
            </button>
          </>
        )}
        {active && !started && (
          <Confirm
            button={t.appointment.cancel}
            question={t.appointment.cancelQuestion}
            yes={t.appointment.cancelYes}
            no={t.appointment.cancelNo}
            disabled={cancel.isPending}
            onYes={() => cancel.mutate()}
          >
            {a.paymentStatus === "paid" && <p>{t.appointment.depositBack}</p>}
            <p>{a.patientEmail ? t.appointment.patientIsTold : t.appointment.callPatient}</p>
          </Confirm>
        )}
      </div>
    </>
  );
}
