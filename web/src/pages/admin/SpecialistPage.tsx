import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import type { AdminSpecialistView, Shift } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Failure, Field, ListState, onSubmit, text } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useAdminServices, useAdminSpecialists, useTimeOff } from "../../queries.ts";
import { ProfileFields, readProfile } from "./Specialists.tsx";

export function SpecialistPage() {
  const { t } = useLanguage();
  const id = Number(useParams().id);
  const specialists = useAdminSpecialists();
  const services = useAdminServices();
  const person = specialists.data?.find((s) => s.id === id);

  return (
    <Page title={person?.name ?? t.specialist}>
      <ListState query={specialists} empty={!person}>
        {t.specialists.notFound}
      </ListState>
      {person && services.data && (
        <div className="sections">
          <Profile person={person} />
          <div>
            <WorkingHours person={person} />
            <TimeOff specialistId={person.id} />
          </div>
        </div>
      )}
    </Page>
  );
}

/** After any change here, both the reception and the patients must see the new version. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [["admin"], ["specialists"], ["availability"]]) {
      queryClient.invalidateQueries({ queryKey });
    }
  };
}

function Profile({ person }: { person: AdminSpecialistView }) {
  const { specialists: t } = useLanguage().t;
  const save = useMutation({
    mutationFn: (form: FormData) =>
      api("PUT", `/admin/specialists/${person.id}`, readProfile(form)),
    onSuccess: useRefresh(),
  });
  return (
    <section>
      <h2>{t.profile}</h2>
      <p className="muted">{t.account(person.email)}</p>
      <form onSubmit={onSubmit(save.mutate)}>
        <ProfileFields person={person} />
        <Failure error={save.error} />
        <SaveButton label={t.saveProfile} mutation={save} />
      </form>
    </section>
  );
}

function SaveButton(props: {
  label: string;
  mutation: { isPending: boolean; isSuccess: boolean };
}) {
  const { t } = useLanguage();
  return (
    <div className="actions">
      <button type="submit" className="button" disabled={props.mutation.isPending}>
        {props.label}
      </button>
      {props.mutation.isSuccess && <p role="status">{t.specialists.saved}</p>}
    </div>
  );
}

function WorkingHours({ person }: { person: AdminSpecialistView }) {
  const { t } = useLanguage();
  const [shifts, setShifts] = useState<Shift[]>(person.workingHours);
  const save = useMutation({
    mutationFn: () => api("PUT", `/admin/specialists/${person.id}/working-hours`, shifts),
    onSuccess: useRefresh(),
  });
  const change = (next: Shift[]) => {
    save.reset();
    setShifts(next);
  };
  const edit = (index: number, part: Partial<Shift>) =>
    change(shifts.map((shift, i) => (i === index ? { ...shift, ...part } : shift)));

  return (
    <section>
      <h2>{t.hours.title}</h2>
      <form onSubmit={onSubmit(() => save.mutate())}>
        <ul className="hours-form">
          {t.hours.weekdays.map((name, i) => {
            const weekday = i + 1;
            const today = shifts
              .map((shift, index) => ({ shift, index }))
              .filter(({ shift }) => shift.weekday === weekday);
            const last = today.at(-1)?.shift;
            return (
              <li key={name}>
                <h3>{name}</h3>
                <div>
                  {today.length === 0 && <p className="muted">{t.hours.free}</p>}
                  {today.map(({ shift, index }) => (
                    <div key={index} className="shift">
                      <input
                        type="time"
                        aria-label={t.hours.from(name)}
                        value={shift.start}
                        onChange={(event) => edit(index, { start: event.target.value })}
                        required
                      />
                      <span aria-hidden="true">–</span>
                      <input
                        type="time"
                        aria-label={t.hours.to(name)}
                        value={shift.end}
                        onChange={(event) => edit(index, { end: event.target.value })}
                        required
                      />
                      <button
                        type="button"
                        className="link"
                        aria-label={t.hours.remove(`${shift.start}–${shift.end}`, name)}
                        onClick={() => change(shifts.filter((_, other) => other !== index))}
                      >
                        {t.remove}
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="link"
                  aria-label={t.hours.add(name)}
                  onClick={() =>
                    change([
                      ...shifts,
                      last
                        ? { weekday, start: last.end, end: "18:00" }
                        : { weekday, start: "09:00", end: "17:00" },
                    ])
                  }
                >
                  {t.add}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="hint">{t.hours.hint}</p>
        <Failure error={save.error} />
        <SaveButton label={t.hours.save} mutation={save} />
      </form>
    </section>
  );
}

function TimeOff({ specialistId }: { specialistId: number }) {
  const { t } = useLanguage();
  const timeOff = useTimeOff(specialistId);
  const refresh = useRefresh();
  const format = useFormat();
  const today = format.today();
  const [from, setFrom] = useState("");

  const add = useMutation({
    mutationFn: (form: FormData) =>
      api("POST", `/admin/specialists/${specialistId}/time-off`, {
        from: text(form, "from"),
        to: text(form, "to"),
        reason: text(form, "reason"),
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: number) => api("DELETE", `/admin/time-off/${id}`),
    onSuccess: refresh,
  });
  const show = (date: string) => format.date(date, { day: "numeric", month: "long" });

  return (
    <section>
      <h2>{t.timeOff.title}</h2>
      <ListState query={timeOff} empty={timeOff.data?.length === 0}>
        {t.timeOff.empty}
      </ListState>
      {timeOff.data && timeOff.data.length > 0 && (
        <ul className="rows">
          {timeOff.data.map((period) => (
            <li key={period.id}>
              <strong>
                {period.from === period.to
                  ? show(period.from)
                  : `${show(period.from)} – ${show(period.to)}`}
              </strong>
              <span>{period.reason}</span>
              <button type="button" className="link" onClick={() => remove.mutate(period.id)}>
                {t.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit(add.mutate)} className="time-off-form">
        <div className="fields">
          <Field
            label={t.timeOff.first}
            name="from"
            type="date"
            min={today}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            required
          />
          <Field label={t.timeOff.last} name="to" type="date" min={from || today} required />
        </div>
        <Field label={t.timeOff.reason} name="reason" maxLength={200} />
        <Failure error={add.error ?? remove.error} />
        <SaveButton label={t.timeOff.add} mutation={add} />
      </form>
    </section>
  );
}
