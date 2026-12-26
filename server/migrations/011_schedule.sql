ALTER TABLE services
  -- Kept free after every appointment, for cleaning up and for notes.
  ADD COLUMN break_minutes integer NOT NULL DEFAULT 0 CHECK (break_minutes BETWEEN 0 AND 120);

CREATE TABLE rooms (
  id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name   text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true
);

-- Where a service can take place. A service without rooms can be done anywhere.
CREATE TABLE service_rooms (
  service_id integer NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  room_id    integer NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  PRIMARY KEY (service_id, room_id)
);

ALTER TABLE appointments
  ADD COLUMN room_id integer REFERENCES rooms (id),
  -- The end of the appointment and of the break after it.
  ADD COLUMN busy_until timestamptz;
UPDATE appointments SET busy_until = ends_at;
ALTER TABLE appointments
  ALTER COLUMN busy_until SET NOT NULL,
  ADD CHECK (busy_until >= ends_at),
  DROP CONSTRAINT specialist_is_free;
ALTER TABLE appointments
  ADD CONSTRAINT specialist_is_free EXCLUDE USING gist (
    specialist_id WITH =,
    tstzrange(starts_at, busy_until) WITH &&
  ) WHERE (status NOT IN ('cancelled', 'expired')),
  -- The same rule for rooms: PostgreSQL never lets two appointments into one room.
  ADD CONSTRAINT room_is_free EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(starts_at, busy_until) WITH &&
  ) WHERE (room_id IS NOT NULL AND status NOT IN ('cancelled', 'expired'));

-- What happened to an appointment, and who did it. Rows are only ever added.
CREATE TABLE appointment_changes (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id integer NOT NULL REFERENCES appointments (id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (
    kind IN ('booked', 'paid', 'moved', 'cancelled', 'expired', 'completed', 'no_show')
  ),
  actor          text NOT NULL CHECK (actor IN ('patient', 'staff', 'system')),
  user_id        integer REFERENCES users (id),
  -- Only for 'moved': where the appointment was before.
  old_starts_at     timestamptz,
  old_specialist_id integer REFERENCES specialists (id),
  created_at     timestamptz NOT NULL,
  CHECK ((actor = 'staff') = (user_id IS NOT NULL)),
  CHECK ((kind = 'moved') = (old_starts_at IS NOT NULL AND old_specialist_id IS NOT NULL))
);
CREATE INDEX appointment_changes_appointment ON appointment_changes (appointment_id);

INSERT INTO appointment_changes (appointment_id, kind, actor, created_at)
SELECT id, 'booked', 'patient', created_at FROM appointments;
INSERT INTO appointment_changes (appointment_id, kind, actor, user_id, created_at)
SELECT id, 'cancelled', CASE WHEN cancelled_by IS NULL THEN 'patient' ELSE 'staff' END,
       cancelled_by, cancelled_at
FROM appointments WHERE status = 'cancelled';
ALTER TABLE appointments DROP COLUMN cancelled_by;

-- People who want a time when none is free. They get one email, when a time opens.
CREATE TABLE waiting_list (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  patient_id    integer NOT NULL REFERENCES patients (id),
  service_id    integer NOT NULL REFERENCES services (id),
  -- NULL: anyone who offers the service.
  specialist_id integer REFERENCES specialists (id),
  from_date     date NOT NULL,
  to_date       date NOT NULL,
  created_at    timestamptz NOT NULL,
  checked_at    timestamptz NOT NULL,
  notified_at   timestamptz,
  CHECK (to_date >= from_date)
);
CREATE INDEX waiting_list_open ON waiting_list (checked_at) WHERE notified_at IS NULL;

-- The secret address of a specialist's agenda, for their own calendar app.
ALTER TABLE specialists
  ADD COLUMN calendar_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
