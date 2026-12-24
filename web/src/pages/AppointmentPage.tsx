import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { AppointmentView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { AppointmentCard } from "../components/AppointmentCard.tsx";
import { Confirm } from "../components/Confirm.tsx";
import { Failure, ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { STATUS, useFormat } from "../format.ts";
import { useAppointment, useClinic, useMe } from "../queries.ts";

export function AppointmentPage() {
  const { id = "" } = useParams();
  const appointment = useAppointment(id);

  return (
    <Page title="Programare" narrow>
      <ListState query={appointment}>{null}</ListState>
      {appointment.data && <Details appointment={appointment.data} />}
    </Page>
  );
}

function Details({ appointment: a }: { appointment: AppointmentView }) {
  const clinic = useClinic();
  const me = useMe();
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
    { label: "Serviciu", value: a.serviceName },
    { label: "Specialist", value: a.specialistName },
    ...(a.address ? [{ label: "Adresa", value: a.address }] : []),
    { label: "Preț", value: format.money(a.priceCents) },
  ];
  if (!isPatient) {
    lines.unshift({ label: "Pacient", value: a.patientName });
    lines.push(
      { label: "Telefon", value: a.patientPhone ?? "nu a lăsat" },
      { label: "Email", value: a.patientEmail },
    );
  }

  return (
    <>
      <AppointmentCard
        day={format.day(a.startsAt)}
        hours={`${format.time(a.startsAt)} – ${format.time(a.endsAt)}`}
        lines={lines}
        stamp={{
          text: STATUS[a.status],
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
            Plătiți avansul de {format.money(a.depositCents)}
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
              Pacientul a venit
            </button>
            <button
              type="button"
              className="button quiet"
              disabled={record.isPending || a.status === "no_show"}
              onClick={() => record.mutate("no_show")}
            >
              Nu a venit
            </button>
          </>
        )}
        {active && !started && (
          <Confirm
            button="Anulați programarea"
            question="Anulați programarea?"
            yes="Da, anulați"
            no="Nu, păstrați"
            disabled={cancel.isPending}
            onYes={() => cancel.mutate()}
          >
            {a.paymentStatus === "paid" && (
              <p>
                {!isPatient || early
                  ? "Avansul va fi returnat."
                  : `Avansul nu se returnează, pentru că mai sunt mai puțin de ${clinic.freeCancellationHours} de ore.`}
              </p>
            )}
            {!isPatient && <p>Pacientul va primi un email.</p>}
          </Confirm>
        )}
      </div>
    </>
  );
}

function DepositNote({ appointment: a }: { appointment: AppointmentView }) {
  const format = useFormat();
  const deposit = format.money(a.depositCents);

  if (a.status === "awaiting_payment" && a.holdExpiresAt) {
    return (
      <p>
        Ora este păstrată până la <strong>{format.time(a.holdExpiresAt)}</strong>. Programarea se
        confirmă după plata avansului.
      </p>
    );
  }
  if (a.status === "expired" && a.paymentStatus !== "refund_due") {
    return <p>Avansul nu a fost plătit la timp, așa că ora a devenit liberă pentru alții.</p>;
  }
  if (a.paymentStatus === "paid") return <p>Avans plătit: {deposit}.</p>;
  if (a.paymentStatus === "refund_due") return <p>Avansul de {deposit} urmează să fie returnat.</p>;
  if (a.paymentStatus === "refunded") return <p>Avansul de {deposit} a fost returnat.</p>;
  return null;
}
