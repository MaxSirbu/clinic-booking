import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { AppointmentCard } from "../components/AppointmentCard.tsx";
import { Confirm } from "../components/Confirm.tsx";
import { Failure, ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useAppointment, useClinic, useMe } from "../queries.ts";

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
  const clinic = useClinic();
  const me = useMe();
  const { t, pick } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const isPatient = me?.id === a.patientId;
  const started = Date.parse(a.startsAt) <= Date.now();
  const active = a.status === "confirmed" || a.status === "awaiting_payment";
  const early = Date.parse(a.startsAt) - Date.now() >= clinic.freeCancellationHours * 3_600_000;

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
  const pay = useMutation({
    mutationFn: () => api<{ url: string }>("POST", `/appointments/${a.id}/pay`),
    onSuccess: (page) => window.location.assign(page.url),
  });

  const lines = [
    { label: t.service, value: pick(a.serviceName, a.serviceNameEn) },
    { label: t.specialist, value: a.specialistName },
    ...(a.address ? [{ label: t.address, value: a.address }] : []),
    { label: t.price, value: format.money(a.priceCents) },
  ];
  if (!isPatient) {
    lines.unshift({ label: t.appointment.patient, value: a.patientName });
    lines.push(
      { label: t.appointment.phone, value: a.patientPhone ?? t.appointment.noPhone },
      { label: t.email, value: a.patientEmail },
    );
  }

  return (
    <>
      <AppointmentCard
        day={format.day(a.startsAt)}
        hours={`${format.time(a.startsAt)} – ${format.time(a.endsAt)}`}
        lines={lines}
        stamp={{
          text: t.status[a.status],
          bad: a.status === "cancelled" || a.status === "expired" || a.status === "no_show",
        }}
      >
        <DepositNote appointment={a} />
        {isPatient && a.status === "awaiting_payment" && (
          <button
            type="button"
            className="button"
            disabled={pay.isPending}
            onClick={() => pay.mutate()}
          >
            {t.appointment.pay(format.money(a.depositCents))}
          </button>
        )}
      </AppointmentCard>

      <Failure error={pay.error ?? cancel.error ?? record.error} />
      <div className="actions">
        {!isPatient && started && ["confirmed", "completed", "no_show"].includes(a.status) && (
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
            {a.paymentStatus === "paid" && (
              <p>
                {!isPatient || early
                  ? t.appointment.depositBack
                  : t.appointment.depositLost(clinic.freeCancellationHours)}
              </p>
            )}
            {!isPatient && <p>{t.appointment.patientIsTold}</p>}
          </Confirm>
        )}
      </div>
    </>
  );
}

function DepositNote({ appointment: a }: { appointment: AppointmentView }) {
  const { appointment: t } = useLanguage().t;
  const format = useFormat();
  const deposit = format.money(a.depositCents);

  if (a.status === "awaiting_payment" && a.holdExpiresAt) {
    return (
      <p>
        {t.heldUntil} <strong>{format.time(a.holdExpiresAt)}</strong>. {t.heldWhy}
      </p>
    );
  }
  if (a.status === "expired" && a.paymentStatus !== "refund_due") {
    return <p>{t.expired}</p>;
  }
  if (a.paymentStatus === "paid") return <p>{t.paid(deposit)}</p>;
  if (a.paymentStatus === "refund_due") return <p>{t.refundDue(deposit)}</p>;
  if (a.paymentStatus === "refunded") return <p>{t.refunded(deposit)}</p>;
  return null;
}
