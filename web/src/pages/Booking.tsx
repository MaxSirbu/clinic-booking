import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import type { AppointmentView, PatientView } from "../../../server/src/schemas.ts";
import { ApiError, api } from "../api.ts";
import { AppointmentCard } from "../components/AppointmentCard.tsx";
import { Failure, ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { PatientPicker } from "../components/PatientPicker.tsx";
import { WeekPicker } from "../components/WeekPicker.tsx";
import { type Draft, useDraft } from "../draft.ts";
import { minutes, useFormat } from "../format.ts";
import { useClinic, useMe, useServices, useSpecialists } from "../queries.ts";
import type { WayBack } from "./SignIn.tsx";

export function Booking() {
  const clinic = useClinic();
  const me = useMe();
  const format = useFormat();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useDraft();
  const [patient, setPatient] = useState<PatientView | null>(null);
  const services = useServices();
  const specialists = useSpecialists();

  // The saved choice can be old. Whatever is no longer offered simply counts as not chosen.
  const offered = services.data?.filter((service) =>
    specialists.data?.some((person) => person.serviceIds.includes(service.id)),
  );
  const service = offered?.find((s) => s.id === draft.serviceId);
  const candidates = specialists.data?.filter(
    (person) => service && person.serviceIds.includes(service.id),
  );
  const specialist = candidates?.find((person) => person.id === draft.specialistId);
  const startsAt = service && specialist ? draft.startsAt : null;

  const byReception = me?.role === "admin";
  const deposit =
    service && clinic.depositsOnline && !byReception && service.depositCents > 0
      ? service.depositCents
      : 0;

  const confirm = useMutation({
    mutationFn: () =>
      api<AppointmentView>("POST", "/appointments", {
        serviceId: draft.serviceId,
        specialistId: draft.specialistId,
        startsAt: draft.startsAt,
        patientId: byReception ? patient?.id : undefined,
      }),
    onSuccess: async (appointment) => {
      setDraft({ serviceId: null, specialistId: null, startsAt: null });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      if (appointment.status === "awaiting_payment") {
        try {
          const page = await api<{ url: string }>("POST", `/appointments/${appointment.id}/pay`);
          window.location.assign(page.url);
          return;
        } catch {
          // The time is held; the next page has a button to try the payment again.
        }
      }
      navigate(`/programari/${appointment.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "slot_taken") {
        setDraft({ ...draft, startsAt: null });
        queryClient.invalidateQueries({ queryKey: ["availability"] });
      }
    },
  });

  if (me?.role === "specialist") return <Navigate to="/agenda" replace />;

  const choose = (change: Partial<Draft>) => {
    confirm.reset();
    setDraft({ ...draft, startsAt: null, ...change });
  };
  const endsAt =
    startsAt &&
    service &&
    new Date(Date.parse(startsAt) + service.durationMinutes * 60_000).toISOString();

  return (
    <Page title="Alegeți când veniți la clinică">
      <div className="booking">
        <div>
          <fieldset>
            <legend>Pentru ce veniți?</legend>
            <ListState
              query={services.error ? services : specialists}
              empty={offered?.length === 0}
            >
              Clinica nu are încă servicii care se pot programa online.
            </ListState>
            <div className="options">
              {offered?.map((s) => (
                <label key={s.id} className="option">
                  <input
                    type="radio"
                    name="service"
                    checked={s.id === service?.id}
                    onChange={() => {
                      const able = specialists.data?.filter((p) => p.serviceIds.includes(s.id));
                      // With a single specialist there is nothing to choose.
                      const only = able?.length === 1 ? able[0]!.id : draft.specialistId;
                      choose({ serviceId: s.id, specialistId: only });
                    }}
                  />
                  <strong>{s.name}</strong>
                  <span>{s.description}</span>
                  <span className="option-end">
                    {minutes(s.durationMinutes)}, {format.money(s.priceCents)}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {service && (
            <fieldset>
              <legend>La cine?</legend>
              <div className="options">
                {candidates?.map((person) => (
                  <label key={person.id} className="option">
                    <input
                      type="radio"
                      name="specialist"
                      checked={person.id === specialist?.id}
                      onChange={() => choose({ specialistId: person.id })}
                    />
                    <strong>{person.name}</strong>
                    <span>
                      {person.title}. {person.bio}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {service && specialist && (
            <section>
              <h2>Când?</h2>
              <WeekPicker
                key={`${service.id}-${specialist.id}`}
                serviceId={service.id}
                specialistId={specialist.id}
                value={startsAt}
                onChange={(start) => choose({ startsAt: start })}
              />
            </section>
          )}
        </div>

        <aside>
          <AppointmentCard
            day={startsAt ? format.day(startsAt) : null}
            hours={startsAt && endsAt ? `${format.time(startsAt)} – ${format.time(endsAt)}` : null}
            lines={[
              { label: "Serviciu", value: service?.name ?? null },
              { label: "Specialist", value: specialist?.name ?? null },
              { label: "Preț", value: service ? format.money(service.priceCents) : null },
            ]}
          >
            {deposit > 0 && (
              <p>
                Pentru confirmare se plătește un avans de {format.money(deposit)}. Îl primiți înapoi
                dacă anulați cu cel puțin {clinic.freeCancellationHours} de ore înainte.
              </p>
            )}
            {byReception && startsAt && <PatientPicker value={patient} onChange={setPatient} />}
            <Failure error={confirm.error} />
            {startsAt && !me && (
              <Link className="button" to="/intrare" state={{ page: "/" } satisfies WayBack}>
                Intrați în cont și confirmați
              </Link>
            )}
            {(!startsAt || me) && (
              <button
                type="button"
                className="button"
                disabled={!startsAt || confirm.isPending || (byReception && !patient)}
                onClick={() => confirm.mutate()}
              >
                {deposit > 0 ? "Continuați la plată" : "Confirmați programarea"}
              </button>
            )}
          </AppointmentCard>
        </aside>
      </div>
    </Page>
  );
}
