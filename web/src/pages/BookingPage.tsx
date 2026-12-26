import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { BookingView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { AppointmentCard, stampOf } from "../components/AppointmentCard.tsx";
import { Confirm } from "../components/Confirm.tsx";
import { DepositNote } from "../components/DepositNote.tsx";
import { Failure, ListState } from "../components/form.tsx";
import { MoveAppointment } from "../components/MoveAppointment.tsx";
import { Page } from "../components/Page.tsx";
import { ReviewForm } from "../components/ReviewForm.tsx";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useBooking, useClinic } from "../queries.ts";

/** The patient's own page. The key in the address is what lets them in. */
export function BookingPage() {
  const { t } = useLanguage();
  const { key = "" } = useParams();
  const booking = useBooking(key);

  return (
    <Page title={t.appointment.yours} narrow>
      <ListState query={booking}>{null}</ListState>
      {booking.data && <Details booking={booking.data} />}
    </Page>
  );
}

function Details({ booking: a }: { booking: BookingView }) {
  const clinic = useClinic();
  const { t, pick } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const started = Date.parse(a.startsAt) <= Date.now();
  const active = a.status === "confirmed" || a.status === "awaiting_payment";
  const early = Date.parse(a.startsAt) - Date.now() >= clinic.freeCancellationHours * 3_600_000;

  const cancel = useMutation({
    mutationFn: () => api("POST", `/bookings/${a.key}/cancel`),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
  const pay = useMutation({
    mutationFn: () => api<{ url: string }>("POST", `/bookings/${a.key}/pay`),
    onSuccess: (page) => window.location.assign(page.url),
  });

  return (
    <>
      <AppointmentCard
        day={format.day(a.startsAt)}
        hours={`${format.time(a.startsAt)} – ${format.time(a.endsAt)}`}
        lines={[
          { label: t.appointment.patient, value: a.patientName },
          { label: t.service, value: pick(a.serviceName, a.serviceNameEn) },
          { label: t.specialist, value: a.specialistName },
          ...(a.address ? [{ label: t.address, value: a.address }] : []),
          { label: t.price, value: format.money(a.priceCents - a.discountCents) },
        ]}
        stamp={stampOf(a.status, t.status)}
      >
        <DepositNote appointment={a} />
        {a.status === "awaiting_payment" && (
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
      {active && !started && (
        <p className="hint">
          {t.appointment.keepLink} {clinic.sendsEmails && t.appointment.linkEmailed}
        </p>
      )}

      {a.recommendations && (
        <section className="part">
          <h2>{t.treatment.recommendations}</h2>
          <p className="written-text">{a.recommendations}</p>
        </section>
      )}
      {a.status === "completed" && <ReviewForm booking={a} />}
      <Failure error={pay.error ?? cancel.error} />
      <div className="actions">
        {active && !started && (
          <a className="button quiet" href={`/api/bookings/${a.key}/calendar.ics`} download>
            {t.appointment.toCalendar}
          </a>
        )}
        {active && early && (
          <MoveAppointment appointment={a} path={`/bookings/${a.key}`} weeks={9} />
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
                {early
                  ? t.appointment.depositBack
                  : t.appointment.depositLost(clinic.freeCancellationHours)}
              </p>
            )}
          </Confirm>
        )}
      </div>
    </>
  );
}
