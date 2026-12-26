import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import type { AppointmentView, BookingView } from "../../../server/src/schemas.ts";
import { ApiError, api } from "../api.ts";
import { AppointmentCard } from "../components/AppointmentCard.tsx";
import { Area, Failure, ListState, onSubmit, text } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { PatientFields, readPatient } from "../components/PatientFields.tsx";
import { PatientPicker, type PickedPatient } from "../components/PatientPicker.tsx";
import { RepeatFields, readRepeat } from "../components/RepeatFields.tsx";
import { Rating } from "../components/Stars.tsx";
import { WaitingListForm } from "../components/WaitingListForm.tsx";
import { WeekPicker } from "../components/WeekPicker.tsx";
import { type Draft, EMPTY, useDraft } from "../draft.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useClinic, useMe, useServices, useSpecialists } from "../queries.ts";

type BookedSeries = { booked: AppointmentView[]; skipped: string[] };

export function Booking() {
  const clinic = useClinic();
  const me = useMe();
  const { language, t, pick } = useLanguage();
  const format = useFormat();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useDraft();
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const services = useServices();
  const specialists = useSpecialists();

  // The saved choice can be old. Whatever is no longer offered simply counts as not chosen.
  const offered = services.data
    ?.filter((s) => specialists.data?.some((person) => person.serviceIds.includes(s.id)))
    .sort((a, b) => pick(a.name, a.nameEn).localeCompare(pick(b.name, b.nameEn), language));
  const service = offered?.find((s) =>
    draft.serviceName ? [s.name, s.nameEn].includes(draft.serviceName) : s.id === draft.serviceId,
  );
  const candidates = specialists.data?.filter(
    (person) => service && person.serviceIds.includes(service.id),
  );
  // With a single specialist there is nothing to choose.
  const chosen =
    candidates?.length === 1
      ? candidates[0]
      : candidates?.find((person) => person.id === draft.specialistId);
  // "Anyone" makes sense only when everybody works at the same address.
  const anyone =
    candidates && candidates.length > 1 && new Set(candidates.map((c) => c.address)).size === 1;
  const specialist = chosen ?? candidates?.find((person) => person.id === draft.withId);
  const startsAt = service && specialist ? draft.startsAt : null;

  const byReception = me !== null;
  const deposit =
    service && clinic.depositsOnline && !byReception && service.depositCents > 0
      ? service.depositCents
      : 0;

  const confirm = useMutation({
    mutationFn: async (form: FormData) => {
      const choice = { serviceId: service?.id, specialistId: specialist?.id, startsAt };
      if (byReception) {
        const body = { ...choice, patientId: patient?.id };
        const repeat = readRepeat(form);
        if (repeat) {
          const series = await api<BookedSeries>("POST", "/appointments/series", {
            ...body,
            ...repeat,
          });
          return { page: "", unpaid: null, series };
        }
        const { id } = await api<AppointmentView>("POST", "/appointments", body);
        return { page: `/appointments/${id}`, unpaid: null };
      }
      const { key, status } = await api<BookingView>("POST", "/bookings", {
        ...choice,
        patient: readPatient(form),
        note: text(form, "note"),
        consent: form.has("consent"),
      });
      return { page: `/appointment/${key}`, unpaid: status === "awaiting_payment" ? key : null };
    },
    onSuccess: async (booked) => {
      setDraft(EMPTY);
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      if (booked.series) return;
      if (booked.unpaid) {
        try {
          const page = await api<{ url: string }>("POST", `/bookings/${booked.unpaid}/pay`);
          window.location.assign(page.url);
          return;
        } catch {
          // The time is held; the next page has a button to try the payment again.
        }
      }
      navigate(booked.page);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "slot_taken") {
        setDraft({ ...draft, startsAt: null });
        queryClient.invalidateQueries({ queryKey: ["availability"] });
      }
    },
  });

  const choose = (change: Partial<Draft>) => {
    confirm.reset();
    setDraft({ ...draft, startsAt: null, withId: null, ...change });
  };

  if (me?.role === "specialist") return <Navigate to="/agenda" replace />;

  if (confirm.data?.series) {
    return <SeriesResult series={confirm.data.series} onClose={confirm.reset} />;
  }
  const endsAt =
    startsAt &&
    service &&
    new Date(Date.parse(startsAt) + service.durationMinutes * 60_000).toISOString();

  return (
    <Page title={t.booking.title}>
      <div className="booking">
        <div>
          <fieldset>
            <legend>{t.booking.what}</legend>
            <ListState
              query={services.error ? services : specialists}
              empty={offered?.length === 0}
            >
              {t.booking.nothingOffered}
            </ListState>
            <div className="options">
              {offered?.map((s) => (
                <label key={s.id} className="option">
                  <input
                    type="radio"
                    name="service"
                    checked={s.id === service?.id}
                    onChange={() => choose({ serviceId: s.id, serviceName: null })}
                  />
                  <strong>{pick(s.name, s.nameEn)}</strong>
                  <span>{pick(s.description, s.descriptionEn)}</span>
                  <span className="option-end">
                    {t.minutes(s.durationMinutes)}, {format.money(s.priceCents)}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {service && (
            <fieldset>
              <legend>{t.booking.who}</legend>
              <div className="options">
                {anyone && (
                  <label className="option">
                    <input
                      type="radio"
                      name="specialist"
                      checked={!chosen}
                      onChange={() => choose({ specialistId: null })}
                    />
                    <strong>{t.booking.anyone}</strong>
                    <span>{t.booking.anyoneWhy}</span>
                  </label>
                )}
                {candidates?.map((person) => (
                  <label key={person.id} className="option">
                    <input
                      type="radio"
                      name="specialist"
                      checked={person.id === chosen?.id}
                      onChange={() => choose({ specialistId: person.id })}
                    />
                    <strong>{person.name}</strong>
                    <span>
                      {pick(person.title, person.titleEn)}. {pick(person.bio, person.bioEn)}
                    </span>
                    {person.address && <span>{person.address}</span>}
                    <Rating rating={person.rating} reviews={person.reviews} />
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {service && (chosen || anyone) && (
            <section>
              <h2>{t.booking.when}</h2>
              <WeekPicker
                key={`${service.id}-${chosen?.id}`}
                search={`/availability?serviceId=${service.id}${
                  chosen ? `&specialistId=${chosen.id}` : ""
                }`}
                weeks={byReception ? 52 : 9}
                value={startsAt}
                onChange={(time) =>
                  choose({ startsAt: time.startsAt, withId: time.specialistIds[0] ?? null })
                }
              />
              {!byReception && (
                <WaitingListForm serviceId={service.id} specialistId={chosen?.id ?? null} />
              )}
            </section>
          )}

          {startsAt && (
            <form id="details" className="details" onSubmit={onSubmit(confirm.mutate)}>
              <h2>{byReception ? t.booking.forWhom : t.contact.title}</h2>
              {byReception ? (
                <>
                  <PatientPicker value={patient} onChange={setPatient} />
                  <RepeatFields />
                </>
              ) : (
                <>
                  {clinic.demo && <p className="notice">{t.contact.demo}</p>}
                  <PatientFields />
                  <Area label={t.contact.noteOptional} name="note" maxLength={500} />
                  <label className="check">
                    <input type="checkbox" name="consent" required />
                    {t.contact.consent}
                  </label>
                </>
              )}
            </form>
          )}
        </div>

        <aside>
          <AppointmentCard
            day={startsAt ? format.day(startsAt) : null}
            hours={startsAt && endsAt ? `${format.time(startsAt)} – ${format.time(endsAt)}` : null}
            lines={[
              { label: t.service, value: service ? pick(service.name, service.nameEn) : null },
              { label: t.specialist, value: specialist?.name ?? null },
              ...(specialist?.address ? [{ label: t.address, value: specialist.address }] : []),
              { label: t.price, value: service ? format.money(service.priceCents) : null },
            ]}
          >
            {deposit > 0 && (
              <p>{t.booking.deposit(format.money(deposit), clinic.freeCancellationHours)}</p>
            )}
            <Failure error={confirm.error} />
            <button
              type="submit"
              form="details"
              className="button"
              disabled={!startsAt || confirm.isPending || (byReception && !patient)}
            >
              {deposit > 0 ? t.booking.continueToPayment : t.booking.confirm}
            </button>
          </AppointmentCard>
        </aside>
      </div>
    </Page>
  );
}

function SeriesResult(props: { series: BookedSeries; onClose: () => void }) {
  const { booked, skipped } = props.series;
  const { t } = useLanguage();
  const format = useFormat();
  return (
    <Page title={t.repeat.done(booked.length)} narrow>
      <ul className="rows">
        {booked.map((a) => (
          <li key={a.id}>
            <Link to={`/appointments/${a.id}`}>{format.day(a.startsAt)}</Link>
            <span>
              {format.time(a.startsAt)}, {a.specialistName}
            </span>
          </li>
        ))}
      </ul>
      {skipped.length > 0 && (
        <p className="notice later">
          {t.repeat.skipped} {skipped.map((start) => format.day(start)).join("; ")}.
        </p>
      )}
      <div className="actions">
        <button type="button" className="button" onClick={props.onClose}>
          {t.menu.newAppointment}
        </button>
      </div>
    </Page>
  );
}
