import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { BookingView, SpecialistView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import type { FreeTime } from "../queries.ts";
import { Choice, Failure } from "./form.tsx";
import { Modal } from "./Modal.tsx";
import { WeekPicker } from "./WeekPicker.tsx";

/** The button and the window for choosing another time. */
export function MoveAppointment(props: {
  appointment: Pick<BookingView, "startsAt" | "endsAt"> & { specialistId: number };
  /** The address of the appointment in the API. */
  path: string;
  /** Who else could take it. A patient stays with the same specialist. */
  specialists?: SpecialistView[];
  weeks: number;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button quiet" onClick={() => setOpen(true)}>
        {t.move.button}
      </button>
      {open && <MoveWindow {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function MoveWindow(props: Parameters<typeof MoveAppointment>[0] & { onClose: () => void }) {
  const { appointment, path, specialists, weeks, onClose } = props;
  const { t } = useLanguage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const [specialistId, setSpecialistId] = useState(appointment.specialistId);
  const [time, setTime] = useState<FreeTime | null>(null);

  const move = useMutation({
    mutationFn: () => api("POST", `${path}/move`, { startsAt: time?.startsAt, specialistId }),
    onSuccess: onClose,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });

  return (
    <Modal title={t.move.title} onClose={onClose}>
      <p>
        {t.move.now(`${format.day(appointment.startsAt)}, ${format.time(appointment.startsAt)}`)}
      </p>
      {specialists && specialists.length > 1 && (
        <Choice
          label={t.specialist}
          value={specialistId}
          onChange={(event) => {
            setSpecialistId(Number(event.target.value));
            setTime(null);
          }}
        >
          {specialists.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </Choice>
      )}
      <WeekPicker
        key={specialistId}
        search={`${path}/availability?specialistId=${specialistId}`}
        weeks={weeks}
        value={time?.startsAt ?? null}
        onChange={setTime}
      />
      <Failure error={move.error} />
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={!time || move.isPending}
          onClick={() => move.mutate()}
        >
          {time
            ? t.move.confirm(`${format.day(time.startsAt)}, ${format.time(time.startsAt)}`)
            : t.move.choose}
        </button>
        <button type="button" className="button quiet" onClick={onClose}>
          {t.cancel}
        </button>
      </div>
    </Modal>
  );
}
